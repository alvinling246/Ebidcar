import { mkdir, readFile, writeFile, rename, unlink } from "node:fs/promises"
import path from "node:path"
import { randomUUID } from "node:crypto"
import { fileURLToPath } from "node:url"
import { sampleListings } from "../../shared/sampleListings.js"
import {
  MarketplaceRepository,
  applyMarketplaceMutation,
  initialMarketplaceState,
  upgradeAuctionState,
} from "./marketplace.js"

export const DEFAULT_DATA_DIRECTORY = fileURLToPath(
  new URL("../../data/local/", import.meta.url),
)

// One process owns a local JSON file and saves through an atomic rename.
export class LocalMarketplaceRepository extends MarketplaceRepository {
  constructor({
    directory = DEFAULT_DATA_DIRECTORY,
    seeds = sampleListings,
  } = {}) {
    super(directory)
    this.file = path.join(this.directory, "marketplace.json")
    this.seeds = seeds
    this.ready = null
  }

  async initialize() {
    if (!this.ready) this.ready = this.load()
    return this.ready
  }

  async load() {
    await mkdir(this.directory, { recursive: true })
    try {
      const original = await readFile(this.file, "utf8")
      this.state = JSON.parse(original)
      if (
        ![1, 2].includes(this.state.version) ||
        !Array.isArray(this.state.listings) ||
        !Array.isArray(this.state.photos)
      ) {
        throw new Error("Unsupported local marketplace data format.")
      }
      if (this.state.version === 1) {
        await writeFile(
          path.join(this.directory, "marketplace.v1.backup.json"),
          original,
          { flag: "wx" },
        ).catch((error) => {
          if (error.code !== "EEXIST") throw error
        })
        upgradeAuctionState(this.state)
        await this.save(this.state)
      }
    } catch (error) {
      if (error.code !== "ENOENT") throw error
      this.state = initialMarketplaceState(this.seeds)
      await this.save(this.state)
    }
  }

  async save(state) {
    const temporary = `${this.file}.tmp-${randomUUID()}`
    try {
      await writeFile(temporary, JSON.stringify(state, null, 2) + "\n", {
        flag: "wx",
      })
      await rename(temporary, this.file)
    } finally {
      await unlink(temporary).catch((error) => {
        if (error.code !== "ENOENT") throw error
      })
    }
  }

  async snapshot() {
    await this.queue
    await this.initialize()
    return structuredClone(this.state)
  }

  async commit(operation) {
    await this.initialize()
    const { next, value } = await applyMarketplaceMutation(
      this.state,
      operation,
    )
    if (next) {
      await this.save(next)
      this.state = next
    }
    return value
  }
}
