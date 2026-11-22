import assert from "node:assert/strict"
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  readdir,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import {
  copyRelationalImportFiles,
  readRelationalImportSource,
} from "../server/repositories/relationalImportSource.js"

const prefix = "ebidcar-relational-source-"
const photoId = "11111111-1234-4000-a000-abcdef000001"
const unusedPhotoId = "11111111-1234-4000-a000-abcdef000002"
const evidenceId = "11111111-1234-4000-a000-abcdef000003"
const evidenceName = `${evidenceId}.pdf`
const overrides = '{"version":1,"listings":[]}\n'
const photo = (id) => ({
  id,
  filename: `${id}.webp`,
  url: `/uploads/photos/${id}.webp`,
  bytes: 4,
})

async function fixture(t) {
  const temporary = await realpath(tmpdir())
  const root = await mkdtemp(path.join(temporary, prefix))
  const sourceDirectory = path.join(root, "source")
  const destination = path.join(root, "trial")
  const sourceFile = path.join(sourceDirectory, "marketplace.json")
  await mkdir(sourceDirectory)
  t.after(async () => {
    const resolved = await realpath(root)
    assert.equal(path.dirname(resolved), temporary)
    assert.ok(path.basename(resolved).startsWith(prefix))
    await rm(resolved, { recursive: true, force: true })
  })
  return { root, sourceDirectory, sourceFile, destination }
}

test("trial copy preserves gallery order, unused tracked photos, archived evidence and overrides", async (t) => {
  const { sourceDirectory, sourceFile, destination } = await fixture(t)
  const pictures = path.join(sourceDirectory, "photos")
  const evidence = path.join(sourceDirectory, "inspection-evidence")
  await mkdir(pictures)
  await mkdir(evidence)
  const first = photo(photoId)
  const unused = photo(unusedPhotoId)
  const state = {
    version: 2,
    revision: 18,
    listings: [{ id: "car-1", photos: [first.url, "d"] }],
    photos: [first, unused],
    orders: {},
    orderHistory: [
      {
        id: "historic-order",
        dispute: { evidence: [{ id: evidenceId, type: "pdf" }] },
      },
    ],
    accounts: [{ id: "test-seller" }],
  }
  await writeFile(sourceFile, JSON.stringify(state))
  await writeFile(path.join(pictures, first.filename), "abcd")
  await writeFile(path.join(pictures, unused.filename), "efgh")
  await writeFile(path.join(pictures, "untracked.webp"), "ignored")
  await writeFile(path.join(evidence, evidenceName), "%PDF-1.5 test")
  await writeFile(
    path.join(sourceDirectory, "market-references.json"),
    overrides,
  )

  const source = await readRelationalImportSource(sourceDirectory)
  assert.equal(source.sourceVersion, 2)
  assert.deepEqual(source.state, state)
  assert.deepEqual(source.fileCounts, {
    photos: 2,
    evidence: 1,
    marketReferences: 1,
  })
  assert.equal(
    (await readRelationalImportSource(sourceDirectory)).fingerprint,
    source.fingerprint,
  )
  assert.equal(
    await copyRelationalImportFiles(source, destination),
    destination,
  )
  assert.deepEqual((await readdir(path.join(destination, "photos"))).sort(), [
    first.filename,
    unused.filename,
  ])
  assert.equal(
    await readFile(path.join(destination, "photos", first.filename), "utf8"),
    "abcd",
  )
  assert.equal(
    await readFile(path.join(destination, "photos", unused.filename), "utf8"),
    "efgh",
  )
  assert.equal(
    await readFile(
      path.join(destination, "inspection-evidence", evidenceName),
      "utf8",
    ),
    "%PDF-1.5 test",
  )
  assert.equal(
    await readFile(path.join(destination, "market-references.json"), "utf8"),
    overrides,
  )
  assert.equal(await readFile(sourceFile, "utf8"), JSON.stringify(state))
  await assert.rejects(copyRelationalImportFiles(source, destination), {
    code: "EEXIST",
  })
})

test("version-one upgrade uses saved timing and never rewrites or backs up the source", async (t) => {
  const { sourceDirectory, sourceFile } = await fixture(t)
  const original = JSON.stringify({
    version: 1,
    listings: [
      { id: "legacy-1", managedBy: "demo-seller", photos: ["a"], endsIn: 90 },
    ],
    photos: [],
  })
  await writeFile(sourceFile, original)
  const timestamp = Math.trunc((await stat(sourceFile)).mtimeMs)
  const source = await readRelationalImportSource(sourceDirectory)
  assert.equal(source.sourceVersion, 1)
  assert.equal(source.state.version, 2)
  assert.equal(source.state.listings[0].buyNowEnabled, false)
  assert.equal(source.state.listings[0].managedBy, "demo-seller")
  assert.equal(source.state.auctions["legacy-1"].endsAt, timestamp + 90000)
  assert.equal(source.state.auctions["legacy-1"].bids[0].at, timestamp)
  assert.deepEqual(
    (await readRelationalImportSource(sourceDirectory)).state,
    source.state,
  )
  assert.equal(await readFile(sourceFile, "utf8"), original)
  assert.deepEqual(await readdir(sourceDirectory), ["marketplace.json"])
})

test("source validation rejects unknown, missing, and linked files", async (t) => {
  const { root, sourceDirectory, sourceFile } = await fixture(t)
  const tracked = photo(photoId)
  const state = {
    version: 2,
    listings: [{ id: "one", photos: [tracked.url] }],
    photos: [],
  }
  await writeFile(sourceFile, JSON.stringify(state))
  await assert.rejects(
    readRelationalImportSource(sourceDirectory),
    /unknown photo/,
  )

  state.photos.push(tracked)
  await writeFile(sourceFile, JSON.stringify(state))
  await assert.rejects(
    readRelationalImportSource(sourceDirectory),
    /photo file is missing/,
  )

  const outside = path.join(root, "outside")
  await mkdir(outside)
  await writeFile(path.join(outside, tracked.filename), "abcd")
  await symlink(
    outside,
    path.join(sourceDirectory, "photos"),
    process.platform === "win32" ? "junction" : "dir",
  )
  await assert.rejects(
    readRelationalImportSource(sourceDirectory),
    /must be a regular file inside the source folder/,
  )
})

test("trial file copy stops on source changes and rolls back a partial destination", async (t) => {
  const { sourceDirectory, sourceFile, destination } = await fixture(t)
  const tracked = photo(photoId)
  const pictures = path.join(sourceDirectory, "photos")
  await mkdir(pictures)
  const file = path.join(pictures, tracked.filename)
  await writeFile(file, "abcd")
  const state = {
    version: 2,
    listings: [{ id: "car", photos: [tracked.url] }],
    photos: [tracked],
  }
  await writeFile(sourceFile, JSON.stringify(state))
  const source = await readRelationalImportSource(sourceDirectory)
  await assert.rejects(
    copyRelationalImportFiles(source, path.join(sourceDirectory, "nested")),
    /outside the source directory/,
  )
  await writeFile(file, "wxyz")
  await assert.rejects(
    copyRelationalImportFiles(source, destination),
    /source asset changed/,
  )
  await assert.rejects(stat(destination), { code: "ENOENT" })
  assert.equal(await readFile(file, "utf8"), "wxyz")

  const next = await readRelationalImportSource(sourceDirectory)
  await writeFile(sourceFile, JSON.stringify({ ...state, revision: 2 }))
  await assert.rejects(
    copyRelationalImportFiles(next, destination),
    /Source data changed/,
  )
  await assert.rejects(stat(destination), { code: "ENOENT" })
})
