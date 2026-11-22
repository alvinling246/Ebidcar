import { createPriceEstimator } from "../server/services/priceEstimation.js"
import { AccountService } from "../server/services/accounts.js"
import assert from "node:assert/strict"
import { once } from "node:events"
import {
  mkdtemp,
  readFile,
  writeFile,
  readdir,
  rm,
  stat,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import sharp from "sharp"
import { createEbidcarServer } from "../server/createServer.js"
import { LocalMarketplaceRepository } from "../server/repositories/localMarketplace.js"
import { PhotoService } from "../server/services/photos.js"
import { PHOTO_FILENAME, MAX_PHOTO_BYTES } from "../shared/photos.js"

const PREFIX = "ebidcar-photo-test-"
async function removeTestDirectory(directory) {
  const resolved = path.resolve(directory)
  // Verify the exact, generated test directory before any recursive removal.
  assert.equal(path.dirname(resolved), path.resolve(tmpdir()))
  assert.ok(path.basename(resolved).startsWith(PREFIX))
  await rm(resolved, { recursive: true, force: true })
}

function listingInput(photos) {
  return {
    brand: "Perodua",
    model: "Myvi",
    variant: "1.5 AV",
    year: 2021,
    engineLitres: 1.5,
    state: "Selangor",
    mileage: 38000,
    transmission: "Auto",
    fuel: "Petrol",
    location: "Shah Alam, Selangor",
    colour: "White",
    price: 48500,
    startBid: 42000,
    reserve: 45000,
    endsIn: 3 * 86400,
    aiLow: 45800,
    aiHigh: 50200,
    photos,
    condition: "Good",
    accidentFree: true,
    notes: "Generated listing for a local persistence test.",
    docs: { grant: true },
  }
}

const jsonRequest = (method, body) => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
})
function form(files) {
  const body = new FormData()
  for (const file of files)
    body.append(
      "photos",
      new Blob([file.data], { type: file.type ?? "image/png" }),
      file.name ?? "car.png",
    )
  return body
}

test(
  "uploaded photos and listing galleries survive a server restart",
  { timeout: 30000 },
  async (t) => {
    const directory = await mkdtemp(path.join(tmpdir(), PREFIX))
    const servers = new Set()
    let cookie
    const fetch = (url, options = {}) =>
      globalThis.fetch(url, {
        ...options,
        headers: {
          ...options.headers,
          "X-Ebidcar-Request": "1",
          ...(cookie ? { Cookie: cookie } : {}),
        },
      })
    const start = async () => {
      const repository = new LocalMarketplaceRepository({ directory })
      if (!cookie) {
        const accounts = new AccountService(repository)
        const user = await accounts.register(
          {
            email: "seller@example.test",
            name: "Test Seller",
            role: "seller",
            password: "a long test passphrase",
          },
          { administrator: true },
        )
        await accounts.claimLegacy(user.email)
        cookie = `ebidcar_session=${(await accounts.issue(user.id)).token}`
      }
      const server = createEbidcarServer({
        repository,
        estimatePrice: createPriceEstimator({ provider: "baseline" }),
      })
      servers.add(server)
      server.httpServer.listen(0, "127.0.0.1")
      await once(server.httpServer, "listening")
      return {
        ...server,
        repository,
        url: `http://127.0.0.1:${server.httpServer.address().port}`,
      }
    }
    const stop = async (server) => {
      await new Promise((resolve) => server.io.close(resolve))
      servers.delete([...servers].find((row) => row.io === server.io))
    }
    t.after(async () => {
      for (const server of servers)
        await new Promise((resolve) => server.io.close(resolve))
      await removeTestDirectory(directory)
    })
    let server = await start()
    let listing, uploaded
    const [largePng, smallPng] = await Promise.all([
      sharp({
        create: {
          width: 2400,
          height: 1600,
          channels: 3,
          background: "#123a8f",
        },
      })
        .png()
        .toBuffer(),
      sharp({
        create: { width: 120, height: 80, channels: 3, background: "#12935a" },
      })
        .png()
        .toBuffer(),
    ])

    await t.test(
      "seed data is initialized once and uploads are normalized to WebP",
      async () => {
        const seeded = await (await fetch(`${server.url}/api/listings`)).json()
        assert.equal(seeded.mode, "local-demo")
        assert.equal(seeded.listings.length, 8)
        assert.equal(seeded.managedIds.length, 4)
        const response = await fetch(`${server.url}/api/uploads/photos`, {
          method: "POST",
          body: form([
            { data: largePng, name: "../outside.png" },
            { data: smallPng },
          ]),
        })
        assert.equal(response.status, 201)
        uploaded = (await response.json()).photos
        assert.equal(uploaded.length, 2)
        assert.ok(
          uploaded.every((photo) => PHOTO_FILENAME.test(photo.filename)),
        )
        assert.equal(uploaded[0].width, 1920)
        assert.equal(uploaded[0].height, 1280)
        const image = await fetch(server.url + uploaded[0].url)
        assert.equal(image.status, 200)
        assert.equal(image.headers.get("content-type"), "image/webp")
        assert.equal(image.headers.get("x-content-type-options"), "nosniff")
        const metadata = await sharp(
          Buffer.from(await image.arrayBuffer()),
        ).metadata()
        assert.equal(metadata.format, "webp")
        assert.equal(metadata.exif, undefined)
        assert.equal((await readdir(path.join(directory, "photos"))).length, 2)
      },
    )

    await t.test(
      "publishing preserves real upload references and cover changes",
      async () => {
        const response = await fetch(
          `${server.url}/api/listings`,
          jsonRequest("POST", listingInput(uploaded.map((photo) => photo.url))),
        )
        assert.equal(response.status, 201)
        listing = (await response.json()).listing
        assert.deepEqual(
          listing.photos,
          uploaded.map((photo) => photo.url),
        )
        assert.equal(listing.reserve, 45000)
        assert.equal(listing.endsAt, null)
        assert.equal(listing.status, "pending_review")
        const update = await fetch(
          `${server.url}/api/listings/${listing.id}`,
          jsonRequest("PATCH", {
            price: 50000,
            photos: [uploaded[1].url, uploaded[0].url],
          }),
        )
        assert.equal(update.status, 200)
        const saved = (await update.json()).listing
        assert.equal(saved.photos[0], uploaded[1].url)
        assert.equal(saved.price, 50000)
        assert.equal(
          (
            await fetch(`${server.url}/api/uploads/photos/${uploaded[0].id}`, {
              method: "DELETE",
            })
          ).status,
          409,
        )
      },
    )

    await t.test(
      "corrupt, unsupported and oversized files are rejected without partial batches",
      async () => {
        for (const files of [
          [{ data: smallPng }, { data: Buffer.from("not an image") }],
          [{ data: Buffer.from("<svg/>"), type: "image/svg+xml" }],
        ]) {
          const response = await fetch(`${server.url}/api/uploads/photos`, {
            method: "POST",
            body: form(files),
          })
          assert.equal(response.status, 415)
        }
        const oversized = await fetch(`${server.url}/api/uploads/photos`, {
          method: "POST",
          body: form([{ data: Buffer.alloc(MAX_PHOTO_BYTES + 1) }]),
        })
        assert.equal(oversized.status, 413)
        assert.equal((await server.repository.snapshot()).photos.length, 2)
        assert.equal((await readdir(path.join(directory, "photos"))).length, 2)
        assert.equal(
          (await fetch(`${server.url}/uploads/photos/marketplace.json`)).status,
          404,
        )
      },
    )

    await t.test(
      "exactly eight files work; nine files and missing images fail",
      async () => {
        const eight = await fetch(`${server.url}/api/uploads/photos`, {
          method: "POST",
          body: form(Array.from({ length: 8 }, () => ({ data: smallPng }))),
        })
        assert.equal(eight.status, 201)
        const nine = await fetch(`${server.url}/api/uploads/photos`, {
          method: "POST",
          body: form(Array.from({ length: 9 }, () => ({ data: smallPng }))),
        })
        assert.equal(nine.status, 400)
        assert.equal(
          (
            await fetch(`${server.url}/api/uploads/photos`, {
              method: "POST",
              body: new FormData(),
            })
          ).status,
          400,
        )
        const badListings = [
          listingInput([]),
          listingInput(["https://untrusted.example/car.png"]),
          listingInput([
            "/uploads/photos/00000000-0000-4000-8000-000000000000.webp",
          ]),
          { ...listingInput(["d"]), reserve: 99000 },
        ]
        for (const input of badListings) {
          const response = await fetch(
            `${server.url}/api/listings`,
            jsonRequest("POST", input),
          )
          assert.equal(response.status, 400)
        }
      },
    )

    await t.test(
      "restart preserves the listing, photos, ownership and auction settings",
      async () => {
        await stop(server)
        server = await start()
        const saved = (
          await (await fetch(`${server.url}/api/listings/${listing.id}`)).json()
        ).listing
        assert.equal(saved.price, 50000)
        assert.deepEqual(saved.photos, [uploaded[1].url, uploaded[0].url])
        assert.equal(saved.endsAt, listing.endsAt)
        const all = await (await fetch(`${server.url}/api/listings`)).json()
        assert.ok(all.managedIds.includes(listing.id))
        assert.equal(all.listings.length, 9)
        assert.equal((await fetch(server.url + saved.photos[0])).status, 200)
      },
    )

    await t.test(
      "gallery removal and deletion persist, with safe unused-photo cleanup",
      async () => {
        const update = await fetch(
          `${server.url}/api/listings/${listing.id}`,
          jsonRequest("PATCH", { photos: [uploaded[1].url] }),
        )
        assert.equal(update.status, 200)
        assert.equal(
          (
            await fetch(`${server.url}/api/uploads/photos/${uploaded[0].id}`, {
              method: "DELETE",
            })
          ).status,
          204,
        )
        await assert.rejects(
          stat(path.join(directory, "photos", uploaded[0].filename)),
          { code: "ENOENT" },
        )
        assert.equal(
          (
            await fetch(`${server.url}/api/listings/${listing.id}`, {
              method: "DELETE",
            })
          ).status,
          204,
        )
        assert.equal(
          (
            await fetch(`${server.url}/api/uploads/photos/${uploaded[1].id}`, {
              method: "DELETE",
            })
          ).status,
          204,
        )
        assert.equal(
          (
            await fetch(`${server.url}/api/listings/myvi-2021`, {
              method: "DELETE",
            })
          ).status,
          204,
        )
        await stop(server)
        server = await start()
        const all = await (await fetch(`${server.url}/api/listings`)).json()
        assert.equal(all.listings.length, 7)
        assert.ok(
          !all.listings.some(
            (row) => row.id === listing.id || row.id === "myvi-2021",
          ),
        )
        assert.equal(
          (await fetch(`${server.url}/api/listings/${listing.id}`)).status,
          404,
        )
      },
    )
  },
)

test("local repository serializes concurrent writes and refuses corrupt source files", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), PREFIX))
  t.after(() => removeTestDirectory(directory))
  const repository = new LocalMarketplaceRepository({ directory, seeds: [] })
  await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      repository.createListing({ id: `test-${i}`, photos: ["d"] }),
    ),
  )
  assert.equal((await repository.listListings()).length, 20)
  const restarted = new LocalMarketplaceRepository({ directory, seeds: [] })
  assert.equal((await restarted.listListings()).length, 20)
  await writeFile(path.join(directory, "marketplace.json"), "{broken")
  const broken = new LocalMarketplaceRepository({ directory })
  await assert.rejects(broken.listListings())
  assert.equal(
    await readFile(path.join(directory, "marketplace.json"), "utf8"),
    "{broken",
  )
})

test("failed photo metadata writes remove only the files from that batch", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), PREFIX))
  t.after(() => removeTestDirectory(directory))
  const repository = new LocalMarketplaceRepository({ directory, seeds: [] })
  repository.addPhotos = async () => {
    throw new Error("Simulated metadata write failure")
  }
  const photos = new PhotoService(repository, path.join(directory, "photos"))
  const buffer = await sharp({
    create: { width: 10, height: 10, channels: 3, background: "white" },
  })
    .png()
    .toBuffer()
  await assert.rejects(
    photos.upload([{ buffer, mimetype: "image/png" }]),
    /Simulated metadata/,
  )
  assert.deepEqual(await readdir(path.join(directory, "photos")), [])
})
