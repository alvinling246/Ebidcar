import { readFile } from "node:fs/promises"
import path from "node:path"
import { DEFAULT_DATA_DIRECTORY } from "../server/repositories/localMarketplace.js"
import { MarketReferenceRepository } from "../server/repositories/marketReferences.js"
import { importMarketReferences } from "../server/services/marketReferenceImport.js"

try {
  const [file, ...extra] = process.argv.slice(2)
  if (!file || extra.length)
    throw new Error("Usage: npm run market:import -- path/to/references.json")
  const data = JSON.parse(await readFile(path.resolve(file), "utf8"))
  if (!Array.isArray(data) && data?.version !== 1)
    throw new Error(
      "Use a JSON array or a version 1 object containing listings.",
    )
  const directory = process.env.LOCAL_DATA_DIRECTORY
    ? path.resolve(process.env.LOCAL_DATA_DIRECTORY)
    : DEFAULT_DATA_DIRECTORY
  const repository = new MarketReferenceRepository({ directory })
  const result = await importMarketReferences(
    repository,
    Array.isArray(data) ? data : data.listings,
  )
  console.log(
    `Imported ${result.imported} observations; ${result.total} reference listings saved to ${repository.file}`,
  )
} catch (error) {
  console.error(`Market reference import failed: ${error.message}`)
  process.exitCode = 1
}
