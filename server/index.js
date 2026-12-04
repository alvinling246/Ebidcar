import { fileURLToPath } from "node:url"
import { readConfig } from "./config/env.js"
import {
  AUCTION_DEADLINE_INTERVAL_MS,
  createEbidcarServer,
} from "./createServer.js"
import { createPriceEstimator } from "./services/priceEstimation.js"
import { createRepository } from "./repositories/createRepository.js"

const config = readConfig()
const repository = createRepository(config)
if (config.storage !== "json") {
  try {
    await repository.initialize()
  } catch (error) {
    const schema =
      config.storage === "mysql-relational"
        ? "mysql-relational-schema.sql"
        : "mysql-schema.sql"
    const detail =
      error.code === "ER_NO_SUCH_TABLE"
        ? `Apply server/repositories/${schema} to the configured database.`
        : (error.code ?? error.message)
    console.error(`Ebidcar could not open MySQL storage. ${detail}`)
    await repository.close()
    process.exit(1)
  }
}
const { httpServer, io } = createEbidcarServer({
  deadlineIntervalMs: AUCTION_DEADLINE_INTERVAL_MS,
  estimatePrice: createPriceEstimator(config.pricing),
  paymentConfig: config.payments,
  accountEmail: config.accountEmail,
  accountSms: config.accountSms,
  photoVision: config.photoVision,
  marketReferenceFeed: config.marketReferenceFeed,
  staticDirectory: fileURLToPath(new URL("../dist/", import.meta.url)),
  repository,
})

const shutdown = () => io.close(() => repository.close?.())
httpServer.on("error", (error) => {
  console.error(`Ebidcar API could not start: ${error.message}`)
  process.exitCode = 1
  shutdown()
})
httpServer.listen(config.port, config.host, () => {
  console.log(
    `Ebidcar API: http://${config.host}:${config.port} (storage: ${config.storage}, pricing: ${config.pricing.provider}, payments: ${config.payments.provider})`,
  )
})

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, shutdown)
}
