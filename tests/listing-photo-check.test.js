import assert from "node:assert/strict"
import { createHash, randomUUID } from "node:crypto"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import sharp from "sharp"
import {
  createListingPhotoCheck,
  PHOTO_VISION_MODEL,
} from "../server/services/listingPhotoCheck.js"

const prefix = "ebidcar-listing-vision-test-"
const declared = { brand: "Perodua", model: "Myvi", colour: "Black" }
const noMatch = { status: "manual_review", findings: [] }

async function fixture(t) {
  const directory = await mkdtemp(path.join(tmpdir(), prefix))
  t.after(async () => {
    const target = path.resolve(directory)
    assert.equal(path.dirname(target), path.resolve(tmpdir()))
    assert.ok(path.basename(target).startsWith(prefix))
    await rm(target, { recursive: true, force: true })
  })
  return {
    directory,
    async file(background) {
      const filename = `${randomUUID()}.webp`
      const bytes = await sharp({
        create: { width: 70, height: 45, channels: 3, background },
      })
        .webp({ quality: 82 })
        .toBuffer()
      await writeFile(path.join(directory, filename), bytes)
      return {
        url: `/uploads/photos/${filename}`,
        digest: createHash("sha256").update(bytes).digest("hex"),
      }
    },
  }
}

test("verified file digests distinguish make, model and exterior colour", async (t) => {
  const f = await fixture(t)
  const known = await f.file("#000000")
  const unrelated = await f.file("#cccccc")
  const references = new Map([[known.digest, declared]])
  let inferenceCalls = 0
  const check = createListingPhotoCheck({
    directory: f.directory,
    references,
    useOllama: true,
    fetchImpl: async () => {
      inferenceCalls++
      return new Response(null, { status: 503 })
    },
  })
  const mismatch = await check({
    brand: "Proton",
    model: "Saga",
    colour: "Ivory White",
    photos: ["a", known.url, unrelated.url],
  })
  assert.deepEqual(mismatch, {
    status: "mismatch",
    findings: [
      {
        photoIndex: 1,
        field: "vehicle",
        observed: "Perodua Myvi",
        evidence: "reference",
      },
      {
        photoIndex: 1,
        field: "colour",
        observed: "Black",
        evidence: "reference",
      },
    ],
  })
  assert.equal(inferenceCalls, 0)
  const checkLocally = createListingPhotoCheck({
    directory: f.directory,
    references,
  })
  assert.deepEqual(
    await checkLocally({
      ...declared,
      colour: "Attitude Black",
      photos: [known.url],
    }),
    { status: "no_mismatch_detected", findings: [] },
  )
  assert.deepEqual(
    await checkLocally({ ...declared, photos: ["a", unrelated.url] }),
    noMatch,
  )
  for (const colour of ["Putih", "白色"]) {
    const result = await checkLocally({
      ...declared,
      colour,
      photos: [known.url],
    })
    assert.equal(result.status, "mismatch")
    assert.deepEqual(
      result.findings.map(({ field }) => field),
      ["colour"],
    )
  }
})

test("loopback vision is bounded and any clashes remain advisory", async (t) => {
  const f = await fixture(t)
  const files = await Promise.all([
    f.file("black"),
    f.file("red"),
    f.file("white"),
  ])
  let requests = 0
  const check = createListingPhotoCheck({
    directory: f.directory,
    useOllama: true,
    fetchImpl: async (url, init) => {
      requests++
      assert.equal(url, "http://127.0.0.1:11434/api/chat")
      assert.equal(init.redirect, "error")
      assert.ok(init.signal instanceof AbortSignal)
      const body = JSON.parse(init.body)
      assert.equal(body.model, PHOTO_VISION_MODEL)
      assert.equal(body.stream, false)
      assert.equal(body.messages[0].images.length, 2)
      assert.equal(body.format.properties.photos.maxItems, 2)
      return Response.json({
        message: {
          content: JSON.stringify({
            photos: [
              { exterior: true, modelBadge: "MYVI", colour: declared.colour },
              {
                exterior: false,
                modelBadge: "Bezza",
                colour: "Red",
              },
            ],
          }),
        },
      })
    },
  })
  const photos = files.map(({ url }) => url)
  const match = await check({ ...declared, photos })
  assert.equal(match.status, "no_mismatch_detected")
  const clash = await check({
    brand: "Proton",
    model: "Saga",
    colour: "White",
    photos,
  })
  assert.deepEqual(clash, {
    status: "possible_mismatch",
    findings: [
      {
        photoIndex: 0,
        field: "vehicle",
        observed: "Perodua Myvi",
        evidence: "vision",
      },
      { photoIndex: 0, field: "colour", observed: "Black", evidence: "vision" },
    ],
  })
  assert.equal(
    requests,
    1,
    "An unchanged gallery reuses observations, not its decision",
  )
})

test("unavailable or malformed vision observations defer to manual review", async (t) => {
  const f = await fixture(t)
  const { url } = await f.file("black")
  const vehicle = { ...declared, photos: [url] }
  for (const fetchImpl of [
    async () => {
      throw new Error("Ollama unavailable")
    },
    async () => Response.json({ message: { content: "not JSON" } }),
    async () => Response.json({ message: { content: '{"photos":[]}' } }),
    async () =>
      Response.json({
        message: {
          content: JSON.stringify({
            photos: [
              {
                exterior: true,
                modelBadge: "unlisted",
                colour: "not paint",
              },
            ],
          }),
        },
      }),
  ]) {
    const check = createListingPhotoCheck({
      directory: f.directory,
      useOllama: true,
      fetchImpl,
    })
    assert.deepEqual(await check(vehicle), noMatch)
  }
})
