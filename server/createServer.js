import { createServer } from "node:http"
import { Server } from "socket.io"
import { createApp } from "./app.js"
import { registerAuctionEvents } from "./realtime/auctions.js"
import { LocalMarketplaceRepository } from "./repositories/localMarketplace.js"
import { AuctionService } from "./services/auctions.js"
import { StripeSandboxPayments } from "./services/stripeSandbox.js"

export const AUCTION_DEADLINE_INTERVAL_MS = 5000

export function createEbidcarServer({
  repository = new LocalMarketplaceRepository(),
  deadlineIntervalMs,
  paymentConfig,
  stripeClient,
  ...options
} = {}) {
  let io
  const onMarketplaceChange = () => {
    io?.emit("marketplace:changed")
    options.onMarketplaceChange?.()
  }
  const auctionService = new AuctionService(repository, {
    now: options.now,
    onChange: onMarketplaceChange,
    paymentProvider: paymentConfig?.provider,
  })
  const stripePayments =
    paymentConfig?.provider === "stripe-sandbox"
      ? new StripeSandboxPayments(repository, {
          config: paymentConfig,
          now: options.now,
          onChange: onMarketplaceChange,
          client: stripeClient,
        })
      : null
  const app = createApp({
    ...options,
    repository,
    onMarketplaceChange,
    auctionService,
    stripePayments,
  })
  const httpServer = createServer(app)
  // Same-origin requests: Vite proxies Socket.IO in development.
  io = new Server(httpServer, {
    serveClient: false,
    maxHttpBufferSize: 16384,
  })
  registerAuctionEvents(io)
  if (deadlineIntervalMs !== undefined) {
    scheduleAuctionDeadlines(
      httpServer,
      auctionService,
      stripePayments,
      deadlineIntervalMs,
    )
  }
  return { app, httpServer, io }
}

function scheduleAuctionDeadlines(
  httpServer,
  auctionService,
  stripePayments,
  intervalMs,
) {
  let timer
  let processing = false
  async function tick() {
    if (processing || !httpServer.listening) return
    processing = true
    try {
      await auctionService.processDeadlines()
      await stripePayments?.processRefunds()
    } catch (error) {
      console.error(
        "Ebidcar could not process auction deadlines or refunds.",
        error,
      )
    } finally {
      processing = false
    }
  }

  httpServer.on("listening", () => {
    // Process missed deadlines even if nobody has opened the app yet.
    void tick()
    timer = setInterval(tick, intervalMs)
    timer.unref()
  })
  httpServer.on("close", () => clearInterval(timer))
}
