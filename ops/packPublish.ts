// Publishes bun-pages as an installable directory for `file:` consumers.
//
// Bun copies a `file:` directory dependency as a whole and ignores `files`,
// so consumers of this checkout got its `.git` (0440 objects, EACCES
// `failed to link package` on the next install) and its `.env*` files.
// `bun pm pack` honours `files` (`dist/`), so pack it,
// extract it to `.pack/releases/<UTC timestamp>-<version>-<pid>/` and swap
// `.pack/current` atomically. Same pattern as `/projects/assets-service`
// (see `/projects/docs/20261118_adaptive-file-dependencies.md`); consumers
// depend on `file:/adaptive/bun-pages/.pack/current`.
//
// Everything written here is group-writable, so every member of the shared
// `projects` group can republish and prune.

import { spawnSync } from "node:child_process"
import {
  chmod,
  lstat,
  mkdir,
  readdir,
  readFile,
  readlink,
  rename,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

/** Name of one published release: `<UTC timestamp>-<version>-<pid>`, so sorting names sorts by age. */
export const packReleaseNameCreate = (version: string, now: Date, pid: number): string => {
  const timestamp = now
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d+Z$/, "Z")
  return `${timestamp}-${version.replace(/[^0-9A-Za-z.+-]/g, "_")}-${pid}`
}

/**
 * Release directories to delete: everything except the `keep` newest and the
 * release `current` points at. Staging dirs (`.staging-*`) of other,
 * possibly still running publishes are never selected.
 */
export const packReleasesPruneSelect = (
  releaseNames: readonly string[],
  currentName: string | undefined,
  keep: number,
): string[] => {
  const releases = releaseNames.filter((name) => !name.startsWith(".")).sort()
  const kept = new Set(releases.slice(Math.max(0, releases.length - keep)))
  if (currentName !== undefined) kept.add(currentName)
  return releases.filter((name) => !kept.has(name))
}

const packageDir = join(dirname(fileURLToPath(import.meta.url)), "..")
const packRoot = join(packageDir, ".pack")
const releasesDir = join(packRoot, "releases")
const currentPath = join(packRoot, "current")
// Files behind the `exports` entries consumers use; a build missing one must never go live.
const requiredFiles = ["package.json", "dist/index.js", "dist/index.d.ts"]
const keepReleases = 3

const publish = async (): Promise<void> => {
  const manifestRaw = await readFile(join(packageDir, "package.json"), "utf8").catch((error: unknown) => {
    throw new Error(`cannot read package.json: ${errorMessage(error)}`)
  })
  const version: unknown = (JSON.parse(manifestRaw) as { version?: unknown }).version
  if (typeof version !== "string") throw new Error("package.json has no version")

  const releaseName = packReleaseNameCreate(version, new Date(), process.pid)
  const stagingDir = join(releasesDir, `.staging-${releaseName}`)
  const releaseDir = join(releasesDir, releaseName)
  await sharedDirEnsure(packRoot)
  await sharedDirEnsure(releasesDir)
  await sharedDirEnsure(stagingDir)

  try {
    await releaseBuild(stagingDir)
    await rename(stagingDir, releaseDir)
    const linkTmp = join(packRoot, `.current-${releaseName}`)
    await rm(linkTmp, { force: true })
    await symlink(join("releases", releaseName), linkTmp)
    await rename(linkTmp, currentPath)
  } catch (error) {
    await rm(stagingDir, { recursive: true, force: true })
    throw error
  }

  const currentTarget = await readlink(currentPath).catch(() => undefined)
  for (const name of packReleasesPruneSelect(
    await readdir(releasesDir).catch(() => [] as string[]),
    currentTarget?.split("/").at(-1),
    keepReleases,
  )) {
    try {
      await rm(join(releasesDir, name), { recursive: true, force: true })
    } catch (error) {
      console.error(`pack:publish: cannot prune ${name}: ${errorMessage(error)}`)
    }
  }
  console.log(`pack:publish: ${releaseName} -> .pack/current`)
}

const releaseBuild = async (stagingDir: string): Promise<void> => {
  const tarball = join(stagingDir, ".package.tgz")
  const packed = spawnSync(
    process.execPath,
    ["pm", "pack", "--ignore-scripts", "--quiet", "--gzip-level", "1", "--filename", tarball],
    { cwd: packageDir, encoding: "utf8" },
  )
  if (packed.error !== undefined) throw new Error(`bun pm pack failed: ${packed.error.message}`)
  if (packed.status !== 0) throw new Error(`bun pm pack failed: ${packed.stderr || packed.stdout}`)

  const extracted = spawnSync("tar", ["-xzf", tarball, "-C", stagingDir, "--strip-components=1", "--no-same-owner"], {
    encoding: "utf8",
  })
  if (extracted.error !== undefined) throw new Error(`tar failed: ${extracted.error.message}`)
  if (extracted.status !== 0) throw new Error(`tar failed: ${extracted.stderr}`)
  await rm(tarball, { force: true })

  for (const file of requiredFiles) {
    const present = await stat(join(stagingDir, file)).then(
      () => true,
      () => false,
    )
    if (!present) throw new Error(`${file} is missing in the packed package (run the build first)`)
  }

  // Bun treats a `file:` directory like source, even when it came from a
  // tarball, and resolves its devDependencies. The published directory is
  // runtime-only.
  const manifestPath = join(stagingDir, "package.json")
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as Record<string, unknown>
  delete manifest.devDependencies
  delete manifest.overrides
  delete manifest.patchedDependencies
  const output = join(stagingDir, ".package.json.tmp")
  await writeFile(output, `${JSON.stringify(manifest, null, 2)}\n`)
  await rename(output, manifestPath)

  await treeModesShare(stagingDir)
}

/** Creates a directory (setgid, group rwx) and only chmods it when this process created it. */
const sharedDirEnsure = async (dir: string): Promise<void> => {
  const created = await mkdir(dir, { recursive: true, mode: 0o2775 })
  if (created !== undefined) await chmod(dir, 0o2775)
}

/** Files 0664 (0775 if executable), dirs 2775; only ever called on files this process just created. */
const treeModesShare = async (dir: string): Promise<void> => {
  await chmod(dir, 0o2775)
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isSymbolicLink()) continue
    if (entry.isDirectory()) {
      await treeModesShare(path)
      continue
    }
    const info = await lstat(path)
    await chmod(path, (info.mode & 0o111) === 0 ? 0o664 : 0o775)
  }
}

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error))

if (import.meta.main) {
  try {
    await publish()
  } catch (error) {
    console.error(`pack:publish: ${errorMessage(error)}`)
    process.exit(1)
  }
}
