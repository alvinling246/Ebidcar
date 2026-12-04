import { spawn } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { HttpError } from "../utils/HttpError.js"
import { SYNTHETIC_ESTIMATE_SOURCE } from "../../shared/priceEstimates.js"

export const MODEL_SOURCE = "historical_listing_experiment"
const root = fileURLToPath(new URL("../../", import.meta.url))
const interpreter = path.join(
  root,
  ".venv",
  process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
)
const unavailable = () =>
  new HttpError(
    503,
    "The price estimation service is unavailable. Please try again.",
  )

export function normalizeModelResult(result, allowSyntheticDemo = false) {
  if (
    !result ||
    typeof result !== "object" ||
    Array.isArray(result) ||
    (result.source !== MODEL_SOURCE &&
      !(allowSyntheticDemo && result.source === SYNTHETIC_ESTIMATE_SOURCE)) ||
    result.currency !== "MYR" ||
    typeof result.model !== "string" ||
    !/^[a-z][a-z0-9_-]{0,63}$/.test(result.model) ||
    typeof result.dataset_last_updated !== "string" ||
    !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z)?$/.test(
      result.dataset_last_updated,
    ) ||
    !Number.isFinite(Date.parse(result.dataset_last_updated)) ||
    new Date(result.dataset_last_updated).toISOString().slice(0, 10) !==
      result.dataset_last_updated.slice(0, 10)
  )
    throw unavailable()
  const common = {
    source: result.source,
    currency: "MYR",
    model: result.model,
    datasetLastUpdated: new Date(result.dataset_last_updated)
      .toISOString()
      .slice(0, 10),
  }
  if (
    result.status === "experimental" &&
    Number.isSafeInteger(result.estimated_price_rm) &&
    result.estimated_price_rm > 0 &&
    result.estimated_price_rm <= 100000000
  )
    return {
      ...common,
      status: "experimental",
      estimatedPrice: result.estimated_price_rm,
      reasons: [],
    }
  if (
    result.status === "insufficient_data" &&
    result.estimated_price_rm === null &&
    Array.isArray(result.reasons) &&
    result.reasons.length > 0 &&
    result.reasons.length <= 10 &&
    result.reasons.every(
      (reason) =>
        typeof reason === "string" && reason.trim() && reason.length <= 400,
    )
  )
    return {
      ...common,
      status: "insufficient_data",
      estimatedPrice: null,
      reasons: result.reasons,
    }
  throw unavailable()
}

// Each process handles one request with a fixed module/path and no shell. The cap
// bounds simultaneous model imports and memory consumption on the local machine.
export function createLocalModelRunner({
  spawnImpl = spawn,
  timeoutMs = 12000,
  maxConcurrent = 2,
  maxOutputBytes = 16384,
} = {}) {
  let active = 0
  return async (vehicle) => {
    if (active >= maxConcurrent)
      throw new HttpError(
        503,
        "The experimental price model is busy. Please try again.",
      )
    const input = JSON.stringify(vehicle)
    if (Buffer.byteLength(input) > 16384) throw unavailable()
    active++
    return new Promise((resolve, reject) => {
      let child,
        timer,
        ended = false,
        failed = false,
        stdout = [],
        bytes = 0
      const finish = (error, result) => {
        if (ended) return
        ended = true
        clearTimeout(timer)
        active--
        if (error) reject(error)
        else resolve(result)
      }
      const fail = () => {
        if (failed || ended) return
        failed = true
        try {
          child.kill("SIGKILL")
        } catch {
          finish(unavailable())
        }
      }
      try {
        child = spawnImpl(interpreter, ["-m", "ml.serve_prediction"], {
          cwd: root,
          shell: false,
          windowsHide: true,
          stdio: ["pipe", "pipe", "pipe"],
          env: { ...process.env, PYTHONUTF8: "1", PYTHONUNBUFFERED: "1" },
        })
        child.once("error", () => finish(unavailable()))
        child.stdout.on("data", (data) => {
          bytes += data.length
          if (bytes > maxOutputBytes) fail()
          else stdout.push(Buffer.from(data))
        })
        child.stderr.on("data", (data) => {
          bytes += data.length
          if (bytes > maxOutputBytes) fail()
        })
        child.stdin.on("error", fail)
        child.once("close", (code) => {
          if (failed || code !== 0) return finish(unavailable())
          try {
            finish(
              null,
              normalizeModelResult(
                JSON.parse(Buffer.concat(stdout).toString("utf8")),
                vehicle.allow_synthetic_demo === true,
              ),
            )
          } catch {
            finish(unavailable())
          }
        })
        timer = setTimeout(fail, timeoutMs)
        child.stdin.end(input)
      } catch {
        try {
          child?.kill("SIGKILL")
        } catch {
          /* The safe failure still wins. */
        }
        finish(unavailable())
      }
    })
  }
}

export const runLocalModel = createLocalModelRunner()
