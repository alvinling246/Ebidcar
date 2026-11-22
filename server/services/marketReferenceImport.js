import { validateReferenceRecords } from "./marketComparisons.js"

export async function importMarketReferences(
  repository,
  input,
  now = Date.now(),
) {
  const incoming = validateReferenceRecords(input, now)
  const existing = validateReferenceRecords(await repository.list(), now)
  const merged = new Map(existing.map((row) => [row.id, row]))
  for (const row of incoming) {
    const before = merged.get(row.id)
    if (before && Date.parse(before.recordedAt) > Date.parse(row.recordedAt))
      throw new Error(
        "An import cannot replace a newer observation with an older one.",
      )
    merged.set(row.id, row)
  }
  const records = validateReferenceRecords([...merged.values()], now)
  await repository.save(records)
  return { imported: incoming.length, total: records.length }
}
