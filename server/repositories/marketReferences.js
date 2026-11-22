import { readFile, mkdir, writeFile, rename, unlink } from "node:fs/promises"
import { randomUUID } from "node:crypto"
import path from "node:path"
import { marketReferences } from "../data/marketReferences.js"
import { HttpError } from "../utils/HttpError.js"

export class MarketReferenceRepository {
  constructor({ directory, file } = {}) {
    this.file =
      file ??
      (directory ? path.join(directory, "market-references.json") : null)
  }
  async list() {
    if (!this.file) return structuredClone(marketReferences)
    try {
      const content = await readFile(this.file, "utf8")
      const data = JSON.parse(content)
      if (data.version !== 1 || !Array.isArray(data.listings))
        throw new Error("Invalid reference file")
      return data.listings
    } catch (error) {
      if (error.code === "ENOENT") return structuredClone(marketReferences)
      throw new HttpError(
        503,
        "Saved market references could not be loaded. Check the reference data file.",
      )
    }
  }
  async save(records) {
    if (!this.file)
      throw new Error(
        "Choose a local directory before saving reference records.",
      )
    await mkdir(path.dirname(this.file), { recursive: true })
    const temporary = `${this.file}.tmp-${randomUUID()}`
    try {
      await writeFile(
        temporary,
        JSON.stringify({ version: 1, listings: records }, null, 2) + "\n",
        { flag: "wx" },
      )
      await rename(temporary, this.file)
    } finally {
      await unlink(temporary).catch((error) => {
        if (error.code !== "ENOENT") throw error
      })
    }
  }
}
