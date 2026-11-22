import { isDeepStrictEqual, parseArgs } from "node:util"
import { readConfig } from "../server/config/env.js"
import { MySqlRelationalRepository } from "../server/repositories/mysqlRelationalMarketplace.js"
import {
  relationalData,
  relationalState,
} from "../server/repositories/mysqlRelationalRows.js"
import {
  copyRelationalImportFiles,
  readRelationalImportSource,
} from "../server/repositories/relationalImportSource.js"

let repository
try {
  const { values } = parseArgs({
    options: { source: { type: "string" }, apply: { type: "boolean" } },
  })
  if (!values.source)
    throw new Error(
      "Usage: node scripts/import-marketplace.js --source <directory> [--apply]",
    )
  const source = await readRelationalImportSource(values.source)
  const state = { ...source.state }
  const sessionsLeftBehind = state.sessions?.length ?? 0
  if (Object.hasOwn(state, "sessions")) state.sessions = []

  const data = relationalData(state)
  if (!isDeepStrictEqual(state, relationalState(data)))
    throw new Error(
      "The source cannot be represented by the relational schema.",
    )
  if (values.apply) {
    const config = readConfig()
    if (config.storage !== "mysql-relational")
      throw new Error(
        "Apply requires MARKETPLACE_STORAGE=mysql-relational in the trial environment.",
      )
    repository = new MySqlRelationalRepository({
      directory: config.dataDirectory,
      connection: config.mysql,
    })
    await repository.importCopy(state, source.fingerprint, () =>
      copyRelationalImportFiles(source, config.dataDirectory),
    )
  }

  console.log(
    JSON.stringify(
      {
        result: values.apply ? "verified_import" : "preview",
        sourceVersion: source.sourceVersion,
        sourceFingerprint: source.fingerprint,
        rows: Object.fromEntries(
          Object.entries(data.tables).map(([table, rows]) => [
            table,
            rows.length,
          ]),
        ),
        files: source.fileCounts,
        archivedOrders: state.orderHistory.length,
        refunds: [...Object.values(state.orders), ...state.orderHistory].filter(
          (order) => order.refund,
        ).length,
        sessionsLeftBehind,
      },
      null,
      2,
    ),
  )
} catch (error) {
  console.error(
    error.errno ? `MySQL import failed (${error.code}).` : error.message,
  )
  process.exitCode = 1
} finally {
  await repository?.close()
}
