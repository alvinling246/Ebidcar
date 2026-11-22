import {
  MODEL_NAMES,
  VEHICLE_MODELS,
  MALAYSIAN_STATES,
} from "../../shared/vehicles.js"
import { HttpError } from "../utils/HttpError.js"
import { MODEL_SOURCE, runLocalModel } from "./localModel.js"

// Original prototype formula: illustrative values, not a trained ML model.
const BASE_PRICES = Object.freeze({
  Myvi: 56000,
  Axia: 36000,
  Saga: 38000,
  Bezza: 42000,
  X50: 92000,
  X70: 125000,
  City: 88000,
  Civic: 130000,
  Vios: 76000,
  Yaris: 72000,
})

export function validateVehicle(input, currentYear = new Date().getFullYear()) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new HttpError(400, "Provide a vehicle object.")
  }
  const { model, year, mileage, brand } = input
  if (!MODEL_NAMES.includes(model))
    throw new HttpError(400, "Choose a supported car model.")
  if (!Number.isInteger(year) || year < 1980 || year > currentYear + 1) {
    throw new HttpError(
      400,
      `Year must be an integer from 1980 to ${currentYear + 1}.`,
    )
  }
  if (
    typeof mileage !== "number" ||
    !Number.isFinite(mileage) ||
    mileage < 0 ||
    mileage > 2000000
  ) {
    throw new HttpError(400, "Mileage must be a number from 0 to 2,000,000 km.")
  }
  if (
    brand !== undefined &&
    (!Object.hasOwn(VEHICLE_MODELS, brand) ||
      !VEHICLE_MODELS[brand].includes(model))
  ) {
    throw new HttpError(
      400,
      "The selected model does not belong to this brand.",
    )
  }
  const vehicle = { model, year, mileage }
  for (const key of [
    "brand",
    "variant",
    "transmission",
    "fuel",
    "location",
    "condition",
  ]) {
    if (input[key] === undefined) continue
    if (typeof input[key] !== "string" || input[key].length > 200) {
      throw new HttpError(400, `${key} must be text of at most 200 characters.`)
    }
    vehicle[key] = input[key]
  }
  if (input.accidentFree !== undefined) {
    if (typeof input.accidentFree !== "boolean")
      throw new HttpError(400, "accidentFree must be a boolean.")
    vehicle.accidentFree = input.accidentFree
  }
  if (input.engineLitres !== undefined) {
    if (
      typeof input.engineLitres !== "number" ||
      !Number.isFinite(input.engineLitres) ||
      input.engineLitres <= 0 ||
      input.engineLitres > 10
    )
      throw new HttpError(
        400,
        "Engine size must be a number greater than 0 and at most 10 litres.",
      )
    vehicle.engineLitres = input.engineLitres
  }
  if (input.state !== undefined) {
    if (!MALAYSIAN_STATES.includes(input.state))
      throw new HttpError(
        400,
        "Choose a valid Malaysian state or federal territory.",
      )
    vehicle.state = input.state
  }
  return vehicle
}

export function baselineEstimate(
  { model, year, mileage },
  currentYear = new Date().getFullYear(),
) {
  const age = Math.max(0, currentYear - year)
  const value = Math.max(
    8000,
    BASE_PRICES[model] * 0.9 ** age - Math.max(0, mileage - age * 15000) * 0.12,
  )
  const mid = Math.round(value / 100) * 100
  return {
    low: Math.round((mid * 0.95) / 100) * 100,
    high: Math.round((mid * 1.05) / 100) * 100,
    start: Math.round((mid * 0.88) / 100) * 100,
    currency: "MYR",
    source: "baseline",
  }
}

export function createPriceEstimator({
  provider = "ml",
  apiUrl,
  apiKey,
  fetchImpl = fetch,
  predictLocal = runLocalModel,
} = {}) {
  if (!["ml", "baseline", "api"].includes(provider))
    throw new Error("Unknown price estimation provider.")
  return async (input) => {
    const vehicle = validateVehicle(input)
    if (provider === "baseline") return baselineEstimate(vehicle)
    if (provider === "ml") {
      const transmissions = {
        Auto: "Automatic",
        Automatic: "Automatic",
        Manual: "Manual",
      }
      const transmission = Object.hasOwn(transmissions, vehicle.transmission)
        ? transmissions[vehicle.transmission]
        : undefined
      if (vehicle.transmission && !transmission)
        throw new HttpError(
          400,
          "Choose Auto or Manual transmission for the experimental model.",
        )
      const reasons = []
      if (!vehicle.brand)
        reasons.push("Provide the vehicle brand for the experimental model.")
      if (vehicle.engineLitres === undefined)
        reasons.push("Provide the engine size for the experimental model.")
      if (vehicle.state === undefined)
        reasons.push("Provide the state for the experimental model.")
      if (!vehicle.transmission)
        reasons.push("Provide the transmission for the experimental model.")
      if (reasons.length)
        return {
          status: "insufficient_data",
          estimatedPrice: null,
          source: MODEL_SOURCE,
          currency: "MYR",
          reasons,
        }
      return predictLocal({
        brand: vehicle.brand,
        model: vehicle.model,
        year: vehicle.year,
        mileage: vehicle.mileage,
        engine_litres: vehicle.engineLitres,
        transmission,
        state: vehicle.state,
      })
    }

    try {
      const response = await fetchImpl(apiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify(vehicle),
        signal: AbortSignal.timeout(10000),
      })
      if (!response.ok) throw new Error("Upstream request failed.")
      const result = await response.json()
      const values = [result.low, result.high, result.start]
      if (
        !values.every(
          (value) =>
            typeof value === "number" && Number.isFinite(value) && value > 0,
        ) ||
        result.low > result.high ||
        result.start > result.high ||
        (result.currency !== undefined && result.currency !== "MYR")
      ) {
        throw new Error("Invalid upstream estimate.")
      }
      return {
        low: result.low,
        high: result.high,
        start: result.start,
        currency: "MYR",
        source: "api",
      }
    } catch {
      throw new HttpError(
        503,
        "The price estimation service is unavailable. Please try again.",
      )
    }
  }
}
