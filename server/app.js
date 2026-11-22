import { existsSync } from "node:fs"
import path from "node:path"
import express from "express"
import { createApiRouter } from "./routes/api.js"
import { errorHandler } from "./middleware/errorHandler.js"
import { createPriceEstimator } from "./services/priceEstimation.js"
import {
  LocalMarketplaceRepository,
  DEFAULT_DATA_DIRECTORY,
} from "./repositories/localMarketplace.js"
import { ListingService } from "./services/listings.js"
import { PhotoService } from "./services/photos.js"
import { HttpError } from "./utils/HttpError.js"
import { AuctionService } from "./services/auctions.js"
import { MarketComparisonService } from "./services/marketComparisons.js"
import { MarketReferenceRepository } from "./repositories/marketReferences.js"
import { AccountService } from "./services/accounts.js"
import { SellerApplicationService } from "./services/sellerApplications.js"
import { ActivityService } from "./services/activity.js"
import { ListingReviewService } from "./services/listingReviews.js"

export function createApp({
  estimatePrice = createPriceEstimator(),
  staticDirectory,
  repository = new LocalMarketplaceRepository(),
  photoDirectory,
  onMarketplaceChange = () => {},
  now,
  stripePayments,
  auctionService = new AuctionService(repository, {
    onChange: onMarketplaceChange,
    now,
    paymentProvider: stripePayments ? "stripe-sandbox" : "demo",
  }),
  marketReferenceRepository,
  secureCookies = process.env.NODE_ENV === "production",
} = {}) {
  const app = express()
  app.disable("x-powered-by")
  if (stripePayments) {
    app.post(
      "/api/payments/stripe/webhook",
      express.raw({ type: "application/json", limit: "256kb" }),
      async (req, res) => {
        await stripePayments.webhook(req.body, req.get("Stripe-Signature"))
        res.status(204).end()
      },
    )
  }
  app.use(express.json({ limit: "16kb" }))
  const listingService = new ListingService(repository, { estimatePrice, now })
  const marketComparisonService = new MarketComparisonService(
    marketReferenceRepository ??
      new MarketReferenceRepository({ directory: repository.directory }),
    { now },
  )
  const photoService = new PhotoService(
    repository,
    photoDirectory ??
      path.join(repository.directory ?? DEFAULT_DATA_DIRECTORY, "photos"),
  )
  app.use(
    "/api",
    createApiRouter({
      estimatePrice,
      repository,
      listingService,
      listingReviewService: new ListingReviewService(repository, {
        now,
        onChange: onMarketplaceChange,
      }),
      photoService,
      auctionService,
      stripePayments,
      marketComparisonService,
      onMarketplaceChange,
      accountService: new AccountService(repository, { now }),
      activityService: new ActivityService(repository, {
        now,
        onChange: onMarketplaceChange,
      }),
      sellerApplicationService: new SellerApplicationService(repository, {
        now,
        onChange: onMarketplaceChange,
      }),
      secureCookies,
    }),
  )
  app.get("/uploads/photos/:filename", async (req, res, next) => {
    const file = await photoService.file(req.params.filename)
    res.set("X-Content-Type-Options", "nosniff")
    res
      .type("image/webp")
      .sendFile(file, { maxAge: "1y", immutable: true }, (error) => {
        if (error)
          next(
            error.code === "ENOENT"
              ? new HttpError(404, "Photo not found.")
              : error,
          )
      })
  })
  app.use("/api", (_req, res) =>
    res.status(404).json({ error: "API endpoint not found." }),
  )

  if (staticDirectory && existsSync(path.join(staticDirectory, "index.html"))) {
    app.use(express.static(staticDirectory))
    // React uses hash routing, so its pages are served through this document.
    app.get("/", (_req, res) =>
      res.sendFile(path.join(staticDirectory, "index.html")),
    )
  }

  app.use((_req, res) => res.status(404).json({ error: "Resource not found." }))
  app.use(errorHandler)
  return app
}
