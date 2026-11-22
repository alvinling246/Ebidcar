import { createHash } from "node:crypto"
import { constants, createReadStream } from "node:fs"
import {
  copyFile,
  lstat,
  mkdir,
  readFile,
  realpath,
  rmdir,
  unlink,
} from "node:fs/promises"
import path from "node:path"
import { PHOTO_FILENAME, SAMPLE_PHOTO_KEYS } from "../../shared/photos.js"
import { upgradeAuctionState } from "./marketplace.js"

const stateFilename = "marketplace.json"
const referencesFilename = "market-references.json"
const directories = { photos: "photos", evidence: "inspection-evidence" }
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex")
const object = (value) =>
  value && typeof value === "object" && !Array.isArray(value)

function parseJson(bytes, label) {
  try {
    return JSON.parse(bytes.toString("utf8"))
  } catch {
    throw new Error(`Invalid ${label} JSON.`)
  }
}

async function regularFile(filename, label, allowMissing = false) {
  try {
    const stats = await lstat(filename)
    if (!stats.isFile() || path.relative(filename, await realpath(filename)))
      throw new Error(
        `${label} must be a regular file inside the source folder.`,
      )
    return stats
  } catch (error) {
    if (error.code !== "ENOENT") throw error
    if (allowMissing) return null
    throw new Error(`${label} is missing.`)
  }
}

async function readDocument(directory, name, optional = false) {
  const filename = path.join(directory, name)
  const stats = await regularFile(filename, name, optional)
  if (!stats) return null
  const data = await readFile(filename)
  return { data, sha256: digest(data), mtime: Math.trunc(stats.mtimeMs) }
}

function assetPath(directory, { kind, name }) {
  if (kind === "photos" && PHOTO_FILENAME.test(name))
    return path.join(directory, directories.photos, name)
  if (kind === "evidence") {
    const extension = path.extname(name)
    const id = path.basename(name, extension)
    if (
      name === id + extension &&
      [".pdf", ".webp"].includes(extension) &&
      PHOTO_FILENAME.test(`${id}.webp`)
    )
      return path.join(directory, directories.evidence, name)
  }
  if (kind === "marketReferences" && name === referencesFilename)
    return path.join(directory, name)
  throw new Error("Invalid marketplace file reference.")
}

async function fileDigest(filename) {
  const hash = createHash("sha256")
  let bytes = 0
  for await (const chunk of createReadStream(filename)) {
    bytes += chunk.length
    hash.update(chunk)
  }
  return { bytes, sha256: hash.digest("hex") }
}

function assetReferences(state) {
  const files = []
  const photoUrls = new Set()
  for (const photo of state.photos) {
    const name = photo?.filename ?? `${photo?.id}.webp`
    const expectedUrl = `/uploads/photos/${name}`
    if (
      !PHOTO_FILENAME.test(name) ||
      name !== `${photo?.id}.webp` ||
      photo.url !== expectedUrl ||
      photoUrls.has(expectedUrl)
    )
      throw new Error("Invalid or duplicate photo metadata.")
    photoUrls.add(expectedUrl)
    files.push({ kind: "photos", name, expectedBytes: photo.bytes })
  }
  for (const listing of state.listings) {
    if (!Array.isArray(listing?.photos))
      throw new Error("Listing gallery references must be an array.")
    if (
      listing.photos.some(
        (ref) => !SAMPLE_PHOTO_KEYS.includes(ref) && !photoUrls.has(ref),
      )
    )
      throw new Error("A listing gallery references an unknown photo.")
  }

  const evidenceFiles = new Set()
  for (const order of [
    ...Object.values(state.orders ?? {}),
    ...(state.orderHistory ?? []),
  ]) {
    const evidence = order?.dispute?.evidence ?? []
    if (!Array.isArray(evidence))
      throw new Error("Invalid inspection evidence metadata.")
    for (const file of evidence) {
      if (
        !PHOTO_FILENAME.test(`${file?.id}.webp`) ||
        !["pdf", "webp"].includes(file.type)
      )
        throw new Error("Invalid inspection evidence metadata.")
      const name = `${file.id}.${file.type}`
      if (evidenceFiles.has(name)) continue
      evidenceFiles.add(name)
      files.push({ kind: "evidence", name })
    }
  }
  return files
}

export async function readRelationalImportSource(directory) {
  const sourceDirectory = await realpath(directory)
  const document = await readDocument(sourceDirectory, stateFilename)
  const state = parseJson(document.data, "marketplace")
  if (
    ![1, 2].includes(state?.version) ||
    !Array.isArray(state.listings) ||
    !Array.isArray(state.photos) ||
    !object(state.orders ?? {}) ||
    !Array.isArray(state.orderHistory ?? [])
  )
    throw new Error("Unsupported local marketplace data format.")

  const sourceVersion = state.version
  const isLegacy = sourceVersion === 1
  if (isLegacy) upgradeAuctionState(state, { now: document.mtime })

  const files = []
  const fileCounts = { photos: 0, evidence: 0, marketReferences: 0 }
  for (const { expectedBytes, ...entry } of assetReferences(state)) {
    const filename = assetPath(sourceDirectory, entry)
    const label =
      entry.kind === "photos"
        ? "An uploaded photo file"
        : "An inspection evidence file"
    await regularFile(filename, label)
    const measured = await fileDigest(filename)
    if (expectedBytes != null && measured.bytes !== expectedBytes)
      throw new Error("An uploaded photo file has an unexpected size.")
    files.push({ ...entry, ...measured })
    fileCounts[entry.kind]++
  }
  const references = await readDocument(
    sourceDirectory,
    referencesFilename,
    true,
  )
  if (references) {
    const data = parseJson(references.data, "market references")
    if (data?.version !== 1 || !Array.isArray(data.listings))
      throw new Error("Unsupported market-reference data format.")
    files.push({
      kind: "marketReferences",
      name: referencesFilename,
      bytes: references.data.length,
      sha256: references.sha256,
    })
    fileCounts.marketReferences++
  }
  const source = {
    sourceDirectory,
    sourceVersion,
    state,
    stateSha256: document.sha256,
    legacyMtime: isLegacy ? document.mtime : null,
    referenceSha256: references?.sha256 ?? null,
    fingerprint: digest(
      JSON.stringify([
        document.sha256,
        isLegacy ? document.mtime : null,
        files,
      ]),
    ),
    files,
    fileCounts,
  }
  await assertRelationalImportSourceUnchanged(source)
  return source
}

// Recheck the documents that select the file set. Each asset is verified as copied.
export async function assertRelationalImportSourceUnchanged(source) {
  const document = await readDocument(source.sourceDirectory, stateFilename)
  const references = await readDocument(
    source.sourceDirectory,
    referencesFilename,
    true,
  )
  if (
    source.stateSha256 !== document.sha256 ||
    (source.legacyMtime !== null && source.legacyMtime !== document.mtime) ||
    source.referenceSha256 !== (references?.sha256 ?? null)
  )
    throw new Error(
      "Source data changed during the trial import. Make a fresh copy and retry.",
    )
}

export async function copyRelationalImportFiles(source, destination) {
  await assertRelationalImportSourceUnchanged(source)
  const resolved = path.resolve(destination)
  const parent = await realpath(path.dirname(resolved))
  const target = path.join(parent, path.basename(resolved))
  const relative = path.relative(source.sourceDirectory, target)
  if (
    !relative ||
    (!path.isAbsolute(relative) &&
      relative !== ".." &&
      !relative.startsWith(`..${path.sep}`))
  )
    throw new Error(
      "The trial file directory must be outside the source directory.",
    )

  await mkdir(target)
  const written = []
  const created = []
  try {
    for (const kind of Object.keys(directories)) {
      if (!source.fileCounts[kind]) continue
      const directory = path.join(target, directories[kind])
      await mkdir(directory)
      created.push(directory)
    }
    for (const entry of source.files) {
      const original = assetPath(source.sourceDirectory, entry)
      const copy = assetPath(target, entry)
      await regularFile(original, "A source asset")
      await copyFile(original, copy, constants.COPYFILE_EXCL)
      written.push(copy)
      const measured = await fileDigest(copy)
      if (entry.sha256 !== measured.sha256 || entry.bytes !== measured.bytes)
        throw new Error(
          "A source asset changed during the trial import. Make a fresh copy and retry.",
        )
    }
    await assertRelationalImportSourceUnchanged(source)
    return target
  } catch (error) {
    await Promise.allSettled(written.map((file) => unlink(file)))
    await Promise.allSettled(created.map((directory) => rmdir(directory)))
    await rmdir(target).catch(() => {})
    throw error
  }
}
