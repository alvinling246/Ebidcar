import { createPool } from "mysql2/promise"
import { sampleListings } from "../../shared/sampleListings.js"
import {
  applyMarketplaceMutation,
  initialMarketplaceState,
  MarketplaceRepository,
} from "./marketplace.js"

const SELECT_STATE = "SELECT payload FROM marketplace_state WHERE id = 1"

function readState(row) {
  const state = row ? JSON.parse(row.payload) : null
  if (
    state?.version !== 2 ||
    !Array.isArray(state.listings) ||
    !Array.isArray(state.photos)
  ) {
    throw new Error("Unsupported MySQL marketplace data format.")
  }
  return state
}

export class MySqlMarketplaceRepository extends MarketplaceRepository {
  constructor({ directory, connection, seeds = sampleListings }) {
    super(directory)
    this.pool = createPool({ ...connection, jsonStrings: true })
    this.seeds = seeds
    this.ready = null
  }

  initialize() {
    this.ready ??= this.load()
    return this.ready
  }

  async load() {
    const [[row]] = await this.pool.execute(SELECT_STATE)
    if (row) {
      readState(row)
      return
    }
    await this.pool.execute(
      "INSERT INTO marketplace_state (id, payload) VALUES (1, ?) ON DUPLICATE KEY UPDATE id = id",
      [JSON.stringify(initialMarketplaceState(this.seeds))],
    )
  }

  async snapshot() {
    await this.queue
    await this.initialize()
    const [[row]] = await this.pool.execute(SELECT_STATE)
    return readState(row)
  }

  async commit(operation) {
    await this.initialize()
    const connection = await this.pool.getConnection()
    try {
      await connection.beginTransaction()
      const [[row]] = await connection.execute(`${SELECT_STATE} FOR UPDATE`)
      const { next, value } = await applyMarketplaceMutation(
        readState(row),
        operation,
      )
      if (next) {
        await connection.execute(
          "UPDATE marketplace_state SET payload = ? WHERE id = 1",
          [JSON.stringify(next)],
        )
      }
      await connection.commit()
      return value
    } catch (error) {
      await connection.rollback().catch(() => connection.destroy())
      throw error
    } finally {
      connection.release()
    }
  }

  async close() {
    await this.queue
    await this.pool.end()
  }
}
