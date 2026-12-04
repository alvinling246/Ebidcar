import { randomUUID } from "node:crypto"
import { VEHICLE_MODELS, MALAYSIAN_STATES } from "../../shared/vehicles.js"
import {
  MAX_PHOTOS,
  SAMPLE_PHOTO_KEYS,
  isUploadedPhoto,
} from "../../shared/photos.js"
import { HttpError } from "../utils/HttpError.js"
import {
  requireRole,
  requireOwner,
  requireMarketplaceAccess,
} from "./accounts.js"
import { createPriceEstimator } from "./priceEstimation.js"
import { canViewListing } from "../../shared/listingReviews.js"

function invalid(message) {
  throw new HttpError(400, message)
}
function text(value, name, max = 200) {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    invalid(`${name} is required and must be at most ${max} characters.`)
  return value.trim()
}
function amount(value, name, minimum = 0) {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < minimum ||
    value > 100000000
  )
    invalid(`${name} is invalid.`)
  return value
}

function vehicleIdentity(input) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    invalid("Provide listing details.")
  const brand = text(input.brand, "Brand"),
    model = text(input.model, "Model")
  if (
    !Object.hasOwn(VEHICLE_MODELS, brand) ||
    !VEHICLE_MODELS[brand].includes(model)
  )
    invalid("Choose a supported brand and model.")
  return { brand, model, colour: text(input.colour, "Colour") }
}

export function listingView(listing, user, history = []) {
  const { managedBy, moderation, ...view } = listing
  return {
    ...view,
    ...(moderation && user && (managedBy === user.id || user.role === "admin")
      ? {
          moderation: {
            ...moderation,
            history: history.filter((row) => row.listingId === listing.id),
          },
        }
      : {}),
  }
}

export class ListingService {
  constructor(
    repository,
    {
      estimatePrice = createPriceEstimator(),
      checkPhotoDetails = async () => ({
        status: "manual_review",
        findings: [],
      }),
      now = () => Date.now(),
    } = {},
  ) {
    this.repository = repository
    this.estimatePrice = estimatePrice
    this.checkPhotoDetails = checkPhotoDetails
    this.now = now
  }

  async validatePhotos(photos, user, existing = []) {
    if (
      !Array.isArray(photos) ||
      photos.length < 1 ||
      photos.length > MAX_PHOTOS ||
      new Set(photos).size !== photos.length
    ) {
      invalid(`Choose between 1 and ${MAX_PHOTOS} different photos.`)
    }
    for (const reference of photos) {
      if (SAMPLE_PHOTO_KEYS.includes(reference)) continue
      if (!isUploadedPhoto(reference))
        invalid("Choose an uploaded photo or a sample photo.")
      try {
        const photo = await this.repository.getPhoto(
          reference.split("/").at(-1).slice(0, -5),
        )
        if (
          user &&
          user.role !== "admin" &&
          photo.ownerId !== user.id &&
          !existing.includes(reference)
        )
          throw new HttpError(403, "Only your own uploaded photos can be used.")
      } catch (error) {
        if (error.status === 404)
          invalid("An uploaded photo no longer exists. Please upload it again.")
        throw error
      }
    }
    return photos
  }

  async checkPhotos(user, input) {
    requireRole(user, "seller")
    requireMarketplaceAccess(user)
    const identity = vehicleIdentity(input)
    let existing
    if (input.listingId !== undefined) {
      existing = await this.repository.getListing(
        text(input.listingId, "Listing ID"),
      )
      requireOwner(existing, user)
      if (!existing.moderation)
        throw new HttpError(
          409,
          "This listing changed. Reload it before submitting your changes.",
        )
    }
    const photos = await this.validatePhotos(
      input.photos,
      user,
      existing?.photos,
    )
    return this.checkPhotoDetails({ ...identity, photos })
  }

  async checkSubmissionPhotos(vehicle) {
    const result = await this.checkPhotoDetails(vehicle)
    if (result.status === "mismatch")
      throw new HttpError(
        422,
        "A reference photo conflicts with the car details. Correct the details or replace the photo.",
      )
    return result
  }

  async estimateListingPrice(vehicle) {
    try {
      return await this.estimatePrice(vehicle)
    } catch (error) {
      if (error.status !== 503) throw error
      // Sellers may still publish at their own prices during a model outage.
      return {
        status: "unavailable",
        estimatedPrice: null,
        currency: "MYR",
        source: "unavailable",
        reasons: [
          "The price estimation service is unavailable. Please try again.",
        ],
      }
    }
  }

  async create(input, user) {
    return this.repository.createListing(await this.prepare(input, user), user)
  }

  async get(id, user) {
    const state = await this.repository.snapshot()
    const listing = state.listings.find((car) => car.id === id)
    if (!listing || !canViewListing(listing, user))
      throw new HttpError(404, "Listing not found.")
    return listingView(listing, user, state.listingReviewHistory)
  }

  async resubmit(id, input, user) {
    requireRole(user, "seller")
    const existing = await this.repository.getListing(id)
    requireOwner(existing, user)
    if (
      !existing.moderation ||
      !Number.isSafeInteger(input?.expectedRevision) ||
      input.expectedRevision !== existing.moderation.revision
    )
      throw new HttpError(
        409,
        "This listing changed. Reload it before submitting your changes.",
      )
    const listing = await this.prepare(input, user, existing)
    return this.repository.submitListingRevision(
      id,
      listing,
      user,
      input.expectedRevision,
      this.now(),
    )
  }

  async prepare(input, user, existing) {
    requireRole(user, "seller")
    requireMarketplaceAccess(user)
    const { brand, model, colour } = vehicleIdentity(input)
    if (
      !Number.isInteger(input.year) ||
      input.year < 1980 ||
      input.year > new Date().getFullYear() + 1
    )
      invalid("Choose a valid vehicle year.")
    if (!["Auto", "Manual"].includes(input.transmission))
      invalid("Choose a valid transmission.")
    if (!["Petrol", "Diesel", "Hybrid"].includes(input.fuel))
      invalid("Choose a valid fuel type.")
    const startBid = amount(input.startBid, "Starting bid", 1),
      price = amount(input.price, "Asking price", 1)
    if (price < startBid)
      invalid("Asking price must be at least the starting bid.")
    const reserve = amount(input.reserve ?? startBid, "Reserve price", 1)
    if (reserve < startBid || reserve > price)
      invalid(
        "Reserve price must be between the starting bid and asking price.",
      )
    if (
      !Number.isInteger(input.endsIn) ||
      input.endsIn < 86400 ||
      input.endsIn > 7 * 86400
    )
      invalid("Auction duration must be between 1 and 7 days.")
    if (
      typeof input.engineLitres !== "number" ||
      !Number.isFinite(input.engineLitres) ||
      input.engineLitres <= 0 ||
      input.engineLitres > 10
    )
      invalid("Enter an engine size greater than 0 and at most 10 litres.")
    if (!MALAYSIAN_STATES.includes(input.state))
      invalid("Choose a Malaysian state or federal territory.")
    const photos = await this.validatePhotos(
      input.photos,
      user,
      existing?.photos,
    )
    if (input.mileage > 2000000)
      invalid("Mileage must not exceed 2,000,000 km.")
    const now = this.now()
    if (
      input.buyNowEnabled !== undefined &&
      typeof input.buyNowEnabled !== "boolean"
    )
      invalid("Buy Now selection must be true or false.")
    const buyNowEnabled = input.buyNowEnabled === true
    const buyNowPrice = buyNowEnabled
      ? amount(input.buyNowPrice, "Buy Now price", 1)
      : null
    if (buyNowEnabled && !Number.isSafeInteger(buyNowPrice))
      invalid("Buy Now price must be a whole-RM amount.")
    if (buyNowEnabled && (buyNowPrice <= startBid || buyNowPrice < reserve))
      invalid(
        "Buy Now price must exceed the starting bid and meet the reserve.",
      )
    // Recompute from validated vehicle details. Browser-supplied predictions and
    // legacy aiLow/aiHigh fields never become trusted model output.
    const [photoCheck, priceEstimate] = await Promise.all([
      this.checkSubmissionPhotos({ brand, model, colour, photos }),
      this.estimateListingPrice({
        brand,
        model,
        year: input.year,
        mileage: input.mileage,
        engineLitres: input.engineLitres,
        state: input.state,
        transmission: input.transmission,
        variant: input.variant,
        fuel: input.fuel,
        location: input.location,
        condition: input.condition,
        accidentFree: input.accidentFree,
      }),
    ])
    return {
      id: `${model.toLowerCase().replace(/[^a-z0-9-]/g, "-")}-${randomUUID()}`,
      brand,
      model,
      variant: text(input.variant, "Variant"),
      year: input.year,
      engineLitres: input.engineLitres,
      state: input.state,
      price,
      startBid,
      reserve,
      currentBid: startBid,
      bids: 0,
      buyNowEnabled,
      buyNowPrice,
      mileage: amount(input.mileage, "Mileage"),
      transmission: input.transmission,
      fuel: input.fuel,
      location: text(input.location, "Location"),
      colour,
      owners: 1,
      seller: user.id,
      managedBy: user.id,
      sellerProfile: {
        name: user.sellerProfile?.name ?? user.name,
        approved: !!user.sellerProfile?.approvedAt,
        verified: false,
        since: new Date(user.createdAt).getFullYear(),
        sold: 0,
        rating: 0,
        city: input.location,
      },
      status: "pending_review",
      moderation: {
        status: "pending",
        revision: 1,
        submittedAt: now,
        reviewedAt: null,
        reviewedBy: null,
        reason: "",
        photoCheck,
      },
      endsIn: input.endsIn,
      endsAt: null,
      startedAt: null,
      priceEstimate,
      aiLow: null,
      aiHigh: null,
      photos,
      condition: ["Excellent", "Good", "Fair", "Needs work"].includes(
        input.condition,
      )
        ? input.condition
        : "Good",
      accidentFree: input.accidentFree === true,
      notes: typeof input.notes === "string" ? input.notes.slice(0, 3000) : "",
      docs: Object.fromEntries(
        ["grant", "roadTax", "insurance", "service"].map((key) => [
          key,
          input.docs?.[key] === true,
        ]),
      ),
      createdAt: now,
      updatedAt: now,
    }
  }

  async update(id, input, user) {
    requireRole(user, "seller", "admin")
    if (
      !input ||
      typeof input !== "object" ||
      Array.isArray(input) ||
      Object.keys(input).length === 0
    )
      invalid("Provide listing changes.")
    const allowed = [
      "price",
      "photos",
      "reserve",
      "endsAt",
      "status",
      "currentBid",
      "buyNowEnabled",
      "buyNowPrice",
    ]
    if (Object.keys(input).some((key) => !allowed.includes(key)))
      invalid("The listing update contains unsupported fields.")
    const listing = await this.repository.getListing(id)
    requireOwner(listing, user)
    requireMarketplaceAccess(user)
    if (
      listing.moderation &&
      ["endsAt", "status", "currentBid"].some((key) => key in input)
    )
      invalid(
        "Use the listing review form to change this listing's auction details.",
      )
    const patch = { ...input }
    if ("buyNowEnabled" in patch && typeof patch.buyNowEnabled !== "boolean")
      invalid("Buy Now selection must be true or false.")
    if (patch.buyNowEnabled === false) patch.buyNowPrice = null
    else if ("buyNowPrice" in patch) {
      amount(patch.buyNowPrice, "Buy Now price", 1)
      if (!Number.isSafeInteger(patch.buyNowPrice))
        invalid("Buy Now price must be a whole-RM amount.")
    }
    if ("photos" in patch)
      await this.validatePhotos(patch.photos, user, listing.photos)
    if ("price" in patch) amount(patch.price, "Asking price", listing.startBid)
    if ("reserve" in patch)
      amount(patch.reserve, "Reserve price", listing.startBid)
    if ((patch.reserve ?? listing.reserve) > (patch.price ?? listing.price))
      invalid("Reserve price cannot exceed the asking price.")
    if (
      "endsAt" in patch &&
      (!Number.isSafeInteger(patch.endsAt) ||
        patch.endsAt <= Date.now() ||
        patch.endsAt > Date.now() + 30 * 86400000)
    )
      invalid("Choose an end time within the next 30 days.")
    if ("status" in patch && !["live", "sold"].includes(patch.status))
      invalid("Unsupported listing status.")
    if ("currentBid" in patch) {
      if (patch.status !== "sold")
        invalid(
          "Closing price is only accepted when marking a demo listing sold.",
        )
      amount(patch.currentBid, "Closing price", listing.startBid)
    }
    if (patch.status === "sold") patch.endsAt = Date.now()
    let photoReview
    if (listing.moderation && "photos" in patch) {
      const changed =
        JSON.stringify(patch.photos) !== JSON.stringify(listing.photos)
      photoReview = {
        revision: listing.moderation.revision,
        photoCheck: changed
          ? await this.checkSubmissionPhotos({
              brand: listing.brand,
              model: listing.model,
              colour: listing.colour,
              photos: patch.photos,
            })
          : listing.moderation.photoCheck,
      }
    }
    return this.repository.updateListing(id, patch, user, photoReview)
  }
}
