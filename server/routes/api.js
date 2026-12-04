import { Router } from "express"
import multer from "multer"
import path from "node:path"
import { MAX_PHOTOS, MAX_PHOTO_BYTES } from "../../shared/photos.js"
import { listingView } from "../services/listings.js"
import { auctionReportCsv } from "../services/adminReporting.js"
import { HttpError } from "../utils/HttpError.js"
import {
  inspectionText,
  withInspectionEvidence,
} from "../services/inspections.js"
import {
  requireRole,
  requireOwner,
  requireMarketplaceAccess,
} from "../services/accounts.js"
import {
  authenticate,
  sameOriginMutation,
  authRateLimit,
  sessionCookie,
} from "../middleware/auth.js"

export function createApiRouter({
  estimatePrice,
  repository,
  listingService,
  listingReviewService,
  photoService,
  auctionService,
  stripePayments,
  marketComparisonService,
  onMarketplaceChange,
  accountService,
  phoneVerification,
  secureCookies,
  sellerApplicationService,
  activityService,
}) {
  const router = Router()
  router.use(authenticate(accountService))
  const limited = authRateLimit()
  const evidenceDirectory = path.join(
    repository.directory,
    "inspection-evidence",
  )
  const uploadEvidence = multer({
    storage: multer.memoryStorage(),
    limits: {
      files: 3,
      fileSize: MAX_PHOTO_BYTES,
      fields: 2,
      fieldSize: 8000,
      parts: 6,
    },
  }).array("evidence", 3)

  router.post(
    "/auctions/:id/inspection",
    sameOriginMutation,
    async (req, res) => {
      if (
        ![
          "continue",
          "cancel",
          "confirm",
          "propose-appointment",
          "accept-appointment",
        ].includes(req.body?.action)
      )
        throw new HttpError(400, "Choose a valid inspection action.")
      await auctionService.inspect(req.params.id, req.body, req.user)
      res.json(await auctionService.snapshot(req.user))
    },
  )
  router.post(
    "/auctions/:id/inspection/report",
    sameOriginMutation,
    async (req, _res, next) => {
      await auctionService.requireInspectionBuyer(req.params.id, req.user)
      next()
    },
    (req, res, next) =>
      uploadEvidence(req, res, (error) => {
        if (!(error instanceof multer.MulterError)) return next(error)
        const tooLarge = error.code === "LIMIT_FILE_SIZE"
        next(
          new HttpError(
            tooLarge ? 413 : 400,
            "Attach up to 3 photos or PDF reports, 5 MB each.",
          ),
        )
      }),
    async (req, res) => {
      const description = inspectionText(req.body.description)
      await withInspectionEvidence(evidenceDirectory, req.files, (evidence) =>
        auctionService.inspect(
          req.params.id,
          {
            action: "report",
            orderId: req.body.orderId,
            description,
            evidence,
          },
          req.user,
        ),
      )
      res.json(await auctionService.snapshot(req.user))
    },
  )
  router.get("/admin/reports/auctions.csv", async (req, res) => {
    requireRole(req.user, "admin")
    const { adminReport } = await auctionService.snapshot(req.user)
    res
      .attachment(`ebidcar-auctions-${adminReport.date}.csv`)
      .type("text/csv")
      .send(auctionReportCsv(adminReport))
  })
  router.get("/admin/inspection-disputes", async (req, res) =>
    res.json({ cases: await auctionService.inspectionCases(req.user) }),
  )
  router.post(
    "/admin/inspection-disputes/:carId",
    sameOriginMutation,
    async (req, res) => {
      requireRole(req.user, "admin")
      if (!["upheld", "dismissed"].includes(req.body?.decision))
        throw new HttpError(400, "Choose a valid inspection decision.")
      await auctionService.inspect(
        req.params.carId,
        {
          action: "review",
          orderId: req.body.orderId,
          decision: req.body.decision,
          reason: inspectionText(req.body.reason),
        },
        req.user,
      )
      res.json({ cases: await auctionService.inspectionCases(req.user) })
    },
  )
  router.get(
    "/inspection-evidence/:orderId/:evidenceId",
    async (req, res, next) => {
      const file = await auctionService.inspectionEvidence(
        req.params.orderId,
        req.params.evidenceId,
        req.user,
      )
      const name = `${file.id}.${file.type}`
      res.set("X-Content-Type-Options", "nosniff")
      res.download(
        path.join(evidenceDirectory, name),
        `inspection-evidence.${file.type}`,
        { cacheControl: false },
        (error) => {
          if (error)
            next(
              error.code === "ENOENT"
                ? new HttpError(404, "Inspection evidence not found.")
                : error,
            )
        },
      )
    },
  )
  router.get("/admin/users", async (req, res) =>
    res.json(await accountService.listForAdmin(req.user)),
  )
  router.post(
    "/admin/users/:id/status",
    sameOriginMutation,
    async (req, res) => {
      const result = await accountService.changeStatus(
        req.user,
        req.params.id,
        req.body,
      )
      onMarketplaceChange()
      res.json(result)
    },
  )
  router.get("/admin/listing-reviews", async (req, res) =>
    res
      .set("Cache-Control", "no-store")
      .json(await listingReviewService.list(req.user)),
  )
  router.post(
    "/admin/listing-reviews/:id",
    sameOriginMutation,
    async (req, res) => {
      const listing = await listingReviewService.review(
        req.user,
        req.params.id,
        req.body,
      )
      res.json({ listing, snapshot: await auctionService.snapshot(req.user) })
    },
  )
  router.post(
    "/listings/:id/resubmit",
    sameOriginMutation,
    async (req, res) => {
      const listing = await listingService.resubmit(
        req.params.id,
        req.body,
        req.user,
      )
      onMarketplaceChange()
      res.json({
        listing: listingView(listing, req.user),
        snapshot: await auctionService.snapshot(req.user),
      })
    },
  )
  router.post("/conversations", sameOriginMutation, async (req, res) => {
    const result = await activityService.open(req.user, req.body?.carId)
    res
      .status(201)
      .json({ ...result, snapshot: await auctionService.snapshot(req.user) })
  })
  router.post(
    "/conversations/:id/messages",
    sameOriginMutation,
    async (req, res) => {
      const result = await activityService.send(
        req.user,
        req.params.id,
        req.body,
      )
      res.json({ result, snapshot: await auctionService.snapshot(req.user) })
    },
  )
  router.post(
    "/conversations/:id/read",
    sameOriginMutation,
    async (req, res) => {
      await activityService.read(req.user, req.params.id, req.body?.through)
      res.json({ snapshot: await auctionService.snapshot(req.user) })
    },
  )
  router.post(
    "/conversations/:id/messages/:mid/report",
    sameOriginMutation,
    async (req, res) => {
      await activityService.report(
        req.user,
        req.params.id,
        req.params.mid,
        req.body?.reason,
      )
      res.json({ snapshot: await auctionService.snapshot(req.user) })
    },
  )
  router.put("/favourites/:id", sameOriginMutation, async (req, res) => {
    await activityService.favourite(req.user, req.params.id, req.body?.saved)
    res.json({ snapshot: await auctionService.snapshot(req.user) })
  })
  router.post(
    "/notifications/:id/read",
    sameOriginMutation,
    async (req, res) => {
      await activityService.readNotifications(
        req.user,
        req.params.id,
        req.body?.audience,
      )
      res.json({ snapshot: await auctionService.snapshot(req.user) })
    },
  )
  router.get("/admin/message-reports", async (req, res) =>
    res
      .set("Cache-Control", "no-store")
      .json({ reports: await activityService.reports(req.user) }),
  )
  router.post(
    "/admin/message-reports/:id",
    sameOriginMutation,
    async (req, res) => {
      await activityService.reviewReport(
        req.user,
        req.params.id,
        req.body?.status,
      )
      res.json({ reports: await activityService.reports(req.user) })
    },
  )
  router.get("/seller-applications/me", async (req, res) =>
    res.json({ application: await sellerApplicationService.mine(req.user) }),
  )
  router.post("/seller-applications", sameOriginMutation, async (req, res) =>
    res.status(201).json({
      application: await sellerApplicationService.submit(req.user, req.body),
    }),
  )
  router.get("/seller-applications", async (req, res) =>
    res.json({ applications: await sellerApplicationService.list(req.user) }),
  )
  router.post(
    "/seller-applications/:id/review",
    sameOriginMutation,
    async (req, res) =>
      res.json({
        application: await sellerApplicationService.review(
          req.user,
          req.params.id,
          req.body,
        ),
      }),
  )
  router.get("/auth/session", (req, res) => res.json({ user: req.user }))
  router.post(
    "/auth/register",
    sameOriginMutation,
    limited,
    async (req, res) => {
      const user = await accountService.register(req.body)
      await accountService.logout(req.sessionToken)
      const session = await accountService.issue(user.id)
      res
        .set("Set-Cookie", sessionCookie(session.token, secureCookies))
        .status(201)
        .json({ user })
    },
  )
  router.post("/auth/login", sameOriginMutation, limited, async (req, res) => {
    const session = await accountService.login(req.body)
    await accountService.logout(req.sessionToken)
    res
      .set("Set-Cookie", sessionCookie(session.token, secureCookies))
      .json({ user: session.user })
  })
  router.post("/auth/logout", sameOriginMutation, async (req, res) => {
    await accountService.logout(req.sessionToken)
    res.set("Set-Cookie", sessionCookie("", secureCookies)).status(204).end()
  })
  router.post(
    "/auth/password",
    sameOriginMutation,
    limited,
    async (req, res) => {
      await accountService.changePassword(req.user, req.body)
      res.set("Set-Cookie", sessionCookie("", secureCookies)).status(204).end()
    },
  )
  router.get("/auth/contact-options", async (req, res) => {
    requireRole(req.user)
    const sms = Boolean(phoneVerification.verifier)
    res.json({
      email: Boolean(accountService.mailer),
      sms,
      pendingPhone: sms ? await phoneVerification.pending(req.user) : null,
    })
  })
  router.post(
    "/auth/email/request",
    sameOriginMutation,
    limited,
    async (req, res) => {
      await accountService.requestEmailVerification(req.user)
      res.status(202).json({ accepted: true })
    },
  )
  router.post(
    "/auth/email/verify",
    sameOriginMutation,
    limited,
    async (req, res) => {
      await accountService.verifyEmail(req.user, req.body?.token)
      onMarketplaceChange()
      res.status(204).end()
    },
  )
  router.post(
    "/auth/password/request",
    sameOriginMutation,
    limited,
    (req, res) => {
      accountService.requestPasswordReset(req.body?.email)
      res.status(202).json({ accepted: true })
    },
  )
  router.post(
    "/auth/password/reset",
    sameOriginMutation,
    limited,
    async (req, res) => {
      await accountService.completePasswordReset(req.body)
      onMarketplaceChange()
      res.status(204).end()
    },
  )
  router.post(
    "/auth/phone/request",
    sameOriginMutation,
    limited,
    async (req, res) => {
      res
        .status(202)
        .json(await phoneVerification.send(req.user, req.body?.number))
    },
  )
  router.post(
    "/auth/phone/verify",
    sameOriginMutation,
    limited,
    async (req, res) => {
      await phoneVerification.confirm(req.user, req.body)
      onMarketplaceChange()
      res.status(204).end()
    },
  )
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      files: MAX_PHOTOS,
      fileSize: MAX_PHOTO_BYTES,
      fields: 0,
      parts: MAX_PHOTOS + 1,
    },
  }).array("photos", MAX_PHOTOS)

  router.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "ebidcar-api" })
  })

  router.post("/price-estimates", async (req, res) => {
    const estimate = await estimatePrice(req.body)
    res.json(estimate)
  })
  router.post("/market-comparisons", async (req, res) => {
    res
      .set("Cache-Control", "no-store")
      .json(await marketComparisonService.compare(req.body))
  })

  router.get("/listings", async (req, res) => {
    res
      .set("Cache-Control", "no-store")
      .json(await auctionService.snapshot(req.user))
  })
  router.get("/listings/:id", async (req, res) =>
    res.json({
      listing: await listingService.get(req.params.id, req.user),
    }),
  )
  router.post("/listings/photo-check", sameOriginMutation, async (req, res) => {
    res
      .set("Cache-Control", "no-store")
      .json(await listingService.checkPhotos(req.user, req.body))
  })
  router.post("/listings", sameOriginMutation, async (req, res) => {
    requireRole(req.user, "seller")
    const listing = await listingService.create(req.body, req.user)
    onMarketplaceChange()
    res.status(201).json({ listing: listingView(listing, req.user) })
  })
  router.patch("/listings/:id", sameOriginMutation, async (req, res) => {
    requireOwner(await repository.getListing(req.params.id), req.user)
    const listing = await listingService.update(
      req.params.id,
      req.body,
      req.user,
    )
    onMarketplaceChange()
    res.json({ listing: listingView(listing, req.user) })
  })
  router.delete("/listings/:id", sameOriginMutation, async (req, res) => {
    requireRole(req.user, "seller", "admin")
    await repository.deleteListing(req.params.id, req.user)
    onMarketplaceChange()
    res.status(204).end()
  })
  router.post("/auctions/:id/bids", sameOriginMutation, async (req, res) =>
    res.json(await auctionService.bid(req.params.id, req.body, req.user)),
  )
  router.post("/auctions/:id/buy-now", sameOriginMutation, async (req, res) =>
    res.json(await auctionService.buyNow(req.params.id, req.body, req.user)),
  )
  if (stripePayments) {
    router.post(
      "/auctions/:id/checkout",
      sameOriginMutation,
      async (req, res) => {
        res.json(
          await stripePayments.checkout(
            req.params.id,
            req.body?.orderId,
            req.user,
          ),
        )
      },
    )
  }
  router.post("/auctions/:id/demo", sameOriginMutation, async (req, res) =>
    res.json(
      await auctionService.demoAction(req.params.id, req.body, req.user),
    ),
  )
  router.post(
    "/demo/accounts/:buyer/reset",
    sameOriginMutation,
    async (req, res) =>
      res.json(await auctionService.resetDemoBuyer(req.params.buyer, req.user)),
  )
  router.post(
    "/uploads/photos",
    sameOriginMutation,
    (req, _res, next) => {
      requireRole(req.user, "seller")
      requireMarketplaceAccess(req.user)
      next()
    },
    upload,
    async (req, res) => {
      const photos = await photoService.upload(req.files, req.user)
      res.status(201).json({ photos })
    },
  )
  router.delete("/uploads/photos/:id", sameOriginMutation, async (req, res) => {
    requireRole(req.user, "seller", "admin")
    await photoService.removeUnused(req.params.id, req.user)
    res.status(204).end()
  })

  return router
}
