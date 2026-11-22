import { isDeepStrictEqual } from "node:util"
import { createPool } from "mysql2/promise"
import {
  MarketplaceRepository,
  applyMarketplaceMutation,
} from "./marketplace.js"
import {
  relationalData,
  relationalKeys,
  relationalState,
} from "./mysqlRelationalRows.js"

const manifestQuery =
  "SELECT state_version, revision, import_fingerprint, extras FROM migration_manifest WHERE id = 1"
const tables = Object.entries(relationalKeys)
const columns = {
  accounts: ["id", "position", "payload"],
  listings: ["id", "position", "payload"],
  photos: ["id", "position", "payload"],
  listing_photos: ["listing_id", "position", "photo_id", "photo_ref"],
  auctions: ["listing_id", "position", "payload"],
  bids: ["listing_id", "position", "id", "payload"],
  orders: ["id", "listing_id", "archived", "position", "payload"],
}
const quoted = (names) => names.map((name) => `\`${name}\``).join(", ")
const keyWhere = (keys) => keys.map((name) => `\`${name}\` = ?`).join(" AND ")
const valuesOf = (row, names) =>
  names.map((name) =>
    name === "payload" ? JSON.stringify(row[name]) : row[name],
  )
const indexByKey = (rows, keys) =>
  new Map(rows.map((row) => [JSON.stringify(valuesOf(row, keys)), row]))

async function readManifest(connection, lock = false) {
  const [[manifest]] = await connection.execute(
    lock ? `${manifestQuery} FOR UPDATE` : manifestQuery,
  )
  if (!manifest)
    throw new Error("The relational MySQL schema is missing its manifest row.")
  return manifest
}

function requireImported(manifest) {
  if (
    manifest.state_version !== 2 ||
    !manifest.extras ||
    !manifest.import_fingerprint
  )
    throw new Error(
      "Import a marketplace copy before starting the relational test site.",
    )
}

async function readTables(connection) {
  const current = {}
  for (const [table] of tables) {
    const [rows] = await connection.execute(
      `SELECT ${quoted(columns[table])} FROM ${table}`,
    )
    current[table] = rows
  }
  return current
}

async function saveTables(connection, previous, next) {
  const changes = tables.map(([table, keys]) => ({
    table,
    keys,
    previous: indexByKey(previous[table], keys),
    next: indexByKey(next[table], keys),
  }))
  for (const change of changes.toReversed()) {
    for (const [key, record] of change.previous) {
      const replacement = change.next.get(key)
      // Clear changed gallery links first so they cannot hold a removed photo.
      if (
        replacement &&
        (change.table !== "listing_photos" ||
          isDeepStrictEqual(replacement, record))
      )
        continue
      await connection.execute(
        `DELETE FROM ${change.table} WHERE ${keyWhere(change.keys)}`,
        valuesOf(record, change.keys),
      )
      change.previous.delete(key)
    }
  }
  for (const change of changes) {
    const names = columns[change.table]
    const editable = names.filter((name) => !change.keys.includes(name))
    for (const [key, record] of change.next) {
      const previousRecord = change.previous.get(key)
      if (!previousRecord) {
        await connection.execute(
          `INSERT INTO ${change.table} (${quoted(names)}) VALUES (${names.map(() => "?").join(", ")})`,
          valuesOf(record, names),
        )
      } else if (!isDeepStrictEqual(record, previousRecord)) {
        await connection.execute(
          `UPDATE ${change.table} SET ${editable.map((name) => `\`${name}\` = ?`).join(", ")} WHERE ${keyWhere(change.keys)}`,
          [...valuesOf(record, editable), ...valuesOf(record, change.keys)],
        )
      }
    }
  }
}

async function saveManifest(
  connection,
  { state_version, revision, extras },
  fingerprint,
) {
  await connection.execute(
    "UPDATE migration_manifest SET state_version = ?, revision = ?, extras = ?, import_fingerprint = ? WHERE id = 1",
    [state_version, revision, JSON.stringify(extras), fingerprint],
  )
}

export class MySqlRelationalRepository extends MarketplaceRepository {
  constructor({ directory, connection }) {
    super(directory)
    this.pool = createPool(connection)
  }

  async transaction(operation) {
    const connection = await this.pool.getConnection()
    try {
      await connection.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
      await connection.beginTransaction()
      const value = await operation(connection)
      await connection.commit()
      return value
    } catch (error) {
      await connection.rollback().catch(() => connection.destroy())
      throw error
    } finally {
      connection.release()
    }
  }

  async initialize() {
    requireImported(await readManifest(this.pool))
  }

  async snapshot() {
    await this.queue
    return this.transaction(async (connection) => {
      const manifest = await readManifest(connection)
      requireImported(manifest)
      return relationalState({ manifest, tables: await readTables(connection) })
    })
  }

  async commit(operation) {
    return this.transaction(async (connection) => {
      const manifest = await readManifest(connection, true)
      requireImported(manifest)
      const stored = await readTables(connection)
      const current = relationalState({ manifest, tables: stored })
      const { next, value } = await applyMarketplaceMutation(current, operation)
      if (next) {
        const data = relationalData(next)
        await saveTables(connection, stored, data.tables)
        await saveManifest(
          connection,
          data.manifest,
          manifest.import_fingerprint,
        )
      }
      return value
    })
  }

  async importCopy(state, fingerprint, copyFiles) {
    const data = relationalData(state)
    return this.transaction(async (connection) => {
      const manifest = await readManifest(connection, true)
      const stored = await readTables(connection)
      if (
        manifest.state_version !== null ||
        Object.values(stored).some((rows) => rows.length)
      )
        throw new Error(
          "The relational target already contains marketplace data.",
        )
      await saveTables(connection, stored, data.tables)
      await saveManifest(connection, data.manifest, fingerprint)
      const roundTrip = relationalState({
        manifest: await readManifest(connection),
        tables: await readTables(connection),
      })
      if (!isDeepStrictEqual(state, roundTrip))
        throw new Error(
          "The relational copy does not match the source records.",
        )
      await copyFiles()
    })
  }

  async close() {
    await this.queue
    await this.pool.end()
  }
}
