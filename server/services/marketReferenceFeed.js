import { validateReferenceRecords } from "./marketComparisons.js"

const MAX_FEED_BYTES = 4 * 1024 * 1024
const FEED_TIMEOUT_MS = 3000
const CACHE_MS = 60000
const RETRY_MS = 15000

async function readObservations(response, now) {
  if (!response.ok || !response.body)
    throw new Error("Market reference feed did not return data.")
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > MAX_FEED_BYTES)
      throw new Error("Market reference feed is too large.")
    chunks.push(chunk)
  }
  const data = JSON.parse(Buffer.concat(chunks).toString("utf8"))
  if (data?.version !== 1)
    throw new Error("Invalid market reference feed version.")
  return validateReferenceRecords(data.listings, now)
}

export function createMarketReferenceFeed(
  { url, apiKey },
  { fetcher = fetch, now = Date.now } = {},
) {
  let cached
  let expiresAt = 0
  let pending

  async function refresh() {
    try {
      const response = await fetcher(url, {
        headers: {
          Accept: "application/json",
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        redirect: "error",
        signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
      })
      const observations = await readObservations(response, now())
      cached = { status: "checked", observations }
      expiresAt = now() + CACHE_MS
    } catch {
      cached = { status: "unavailable", observations: [] }
      expiresAt = now() + RETRY_MS
    }
    return cached
  }

  return async () => {
    if (cached && now() < expiresAt) return cached
    pending ??= refresh().finally(() => {
      pending = undefined
    })
    return pending
  }
}
