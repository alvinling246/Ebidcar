import assert from "node:assert/strict"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { mkdir, writeFile, rm } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { randomUUID } from "node:crypto"
import { build } from "vite"
import react from "@vitejs/plugin-react"
import {
  getPriceEstimate,
  normalizePriceEstimate,
} from "../shared/priceEstimates.js"
import { verdict } from "../src/data/demo.js"

const point = {
  status: "experimental",
  source: "historical_listing_experiment",
  estimatedPrice: 45000,
  currency: "MYR",
  model: "catboost",
  datasetLastUpdated: "2024-05-06",
  reasons: [],
}

test("point and unsupported estimates never acquire legacy ranges or market verdicts", () => {
  const legacy = { aiLow: 30000, aiHigh: 60000, currentBid: 44000 }
  const original = structuredClone(legacy)
  const result = getPriceEstimate({
    ...legacy,
    priceEstimate: { ...point, low: 30000, high: 60000, start: 28000 },
  })
  assert.equal(result.kind, "point")
  assert.equal(result.estimatedPrice, 45000)
  for (const field of ["low", "high", "start"])
    assert.equal(field in result, false)
  const unsupported = {
    ...legacy,
    priceEstimate: {
      source: point.source,
      status: "insufficient_data",
      estimatedPrice: null,
      reasons: ["Unsupported model."],
    },
  }
  assert.equal(getPriceEstimate(unsupported).kind, "insufficient_data")
  assert.deepEqual(getPriceEstimate(unsupported).reasons, [
    "Unsupported model.",
  ])
  assert.equal(
    getPriceEstimate({ ...legacy, priceEstimate: null }).kind,
    "unavailable",
  )
  assert.equal(getPriceEstimate(legacy).source, "legacy")
  assert.equal(getPriceEstimate(legacy).low, 30000)
  assert.equal(verdict({ ...legacy, priceEstimate: point }, 100), "point")
  assert.equal(verdict({ ...legacy, priceEstimate: point }, 1000000), "point")
  assert.deepEqual(legacy, original)
})

test("invalid estimates cannot leak NaN, zero or fabricated prices into presentation", () => {
  for (const value of [
    null,
    {},
    [],
    { ...point, estimatedPrice: NaN },
    { ...point, estimatedPrice: Infinity },
    { ...point, estimatedPrice: 0 },
    { ...point, estimatedPrice: "45000" },
    { ...point, currency: "USD" },
    { ...point, status: "unavailable", low: 30000, high: 60000 },
  ])
    assert.equal(normalizePriceEstimate(value).kind, "unavailable")
  for (const source of ["baseline", "api"]) {
    const result = normalizePriceEstimate({
      source,
      low: 30000,
      high: 60000,
      start: 28000,
    })
    assert.equal(result.kind, "range")
    assert.equal(result.source, source)
    assert.equal("start" in result, false)
    assert.equal(
      normalizePriceEstimate({ source, low: 60000, high: 30000 }).kind,
      "unavailable",
    )
  }
  assert.equal(
    getPriceEstimate({ aiLow: null, aiHigh: null }).kind,
    "unavailable",
  )
})

test("estimate components show honest point, unsupported and legacy provenance", async (t) => {
  const root = fileURLToPath(new URL("../", import.meta.url))
  const base = path.join(root, ".cache", "estimate-render-tests")
  const directory = path.join(base, randomUUID())
  await mkdir(directory, { recursive: true })
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(directory)), path.resolve(base))
    await rm(directory, { recursive: true, force: true })
  })
  const entry = path.join(directory, "entry.jsx")
  await writeFile(
    entry,
    [
      "export { PriceEstimate } from '../../../src/components/PriceEstimate.jsx';",
      "export { VerdictBadge } from '../../../src/components/ui.jsx';",
      "export { LanguageProvider } from '../../../src/i18n/LanguageProvider.jsx';",
    ].join("\n"),
  )
  const result = await build({
    configFile: false,
    plugins: [react()],
    logLevel: "silent",
    build: { ssr: entry, outDir: directory, emptyOutDir: false, minify: false },
  })
  const output = result.output.find(
    (item) => item.type === "chunk" && item.isEntry,
  )
  const { PriceEstimate, VerdictBadge, LanguageProvider } = await import(
    pathToFileURL(path.join(directory, output.fileName)).href
  )
  const render = (Component, props, language = "en") =>
    renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        { initialLanguage: language },
        React.createElement(Component, props),
      ),
    )
  const html = render(PriceEstimate, { estimate: point })
  assert.ok(html.includes("RM 45,000"))
  assert.ok(html.includes("Experimental AI estimate"))
  assert.ok(
    html.includes("Historical asking-price estimate, not a current valuation."),
  )
  assert.ok(html.includes("CatBoost"))
  assert.ok(html.includes("2024"))
  assert.ok(html.includes("Collection dates are unknown."))
  assert.ok(!html.includes("Suggested starting bid"))
  assert.ok(!html.includes("Fair price"))
  const compact = render(PriceEstimate, { estimate: point, compact: true })
  assert.ok(compact.includes("Historical asking-price estimate"))
  const unsupported = render(PriceEstimate, {
    car: {
      aiLow: 30000,
      aiHigh: 60000,
      priceEstimate: {
        source: point.source,
        status: "insufficient_data",
        reasons: ["Unsupported model."],
      },
    },
  })
  assert.ok(unsupported.includes("Insufficient data"))
  assert.ok(unsupported.includes("Unsupported model."))
  assert.ok(!unsupported.includes("RM "))
  const unavailable = render(PriceEstimate, {
    car: {
      aiLow: null,
      aiHigh: null,
      priceEstimate: { status: "unavailable", source: "unavailable" },
    },
  })
  assert.ok(unavailable.includes("Estimate unavailable"))
  assert.ok(!unavailable.includes("NaN"))
  const old = render(PriceEstimate, { car: { aiLow: 30000, aiHigh: 60000 } })
  assert.ok(old.includes("Sample or legacy price range"))
  assert.ok(old.includes("RM 30,000"))
  assert.ok(old.includes("60,000"))
  assert.ok(old.includes("This is not a trained-model prediction."))
  const formula = render(PriceEstimate, {
    estimate: { source: "baseline", low: 30000, high: 60000, start: 28000 },
  })
  assert.ok(formula.includes("Formula price range"))
  assert.ok(formula.includes("not a trained-model prediction."))
  const badge = render(VerdictBadge, {
    car: { priceEstimate: point, currentBid: 1 },
  })
  assert.ok(badge.includes("Experimental AI"))
  assert.ok(!badge.includes("market"))
  const synthetic = {
    ...point,
    source: "synthetic_demo",
    datasetLastUpdated: "2026-11-29",
  }
  const demoCard = render(PriceEstimate, { estimate: synthetic })
  assert.ok(demoCard.includes("Synthetic demo estimate"))
  assert.ok(demoCard.includes("Trained on simulated asking prices"))
  assert.ok(!demoCard.includes("Historical asking-price estimate"))
  const demoBadge = render(
    VerdictBadge,
    { car: { priceEstimate: synthetic } },
    "ms",
  )
  assert.ok(demoBadge.includes("Anggaran demo sintetik"))
})
