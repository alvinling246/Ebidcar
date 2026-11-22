import { fileURLToPath } from "node:url"
import path from "node:path"

function readPaymentConfig(env) {
  const provider = env.PAYMENT_PROVIDER || "demo"
  if (provider === "demo") return { provider }
  if (provider !== "stripe-sandbox")
    throw new Error("PAYMENT_PROVIDER must be demo or stripe-sandbox.")
  if (!/^sk_test_[a-zA-Z0-9]+$/.test(env.STRIPE_SECRET_KEY ?? ""))
    throw new Error("Stripe Sandbox requires a test STRIPE_SECRET_KEY.")
  if (!/^whsec_[a-zA-Z0-9]+$/.test(env.STRIPE_WEBHOOK_SECRET ?? ""))
    throw new Error("Stripe Sandbox requires STRIPE_WEBHOOK_SECRET.")
  const url = URL.parse(env.STRIPE_APP_ORIGIN ?? "")
  const loopback =
    ["localhost", "[::1]"].includes(url?.hostname) ||
    /^127(?:\.\d{1,3}){3}$/.test(url?.hostname ?? "")
  if (
    !url ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    !(url.protocol === "https:" || (url.protocol === "http:" && loopback))
  )
    throw new Error(
      "STRIPE_APP_ORIGIN must be an HTTPS or local HTTP site origin.",
    )
  return {
    provider,
    secretKey: env.STRIPE_SECRET_KEY,
    webhookSecret: env.STRIPE_WEBHOOK_SECRET,
    appOrigin: url.origin,
  }
}

export function readConfig(env = process.env) {
  const port = Number(env.API_PORT || 3001)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("API_PORT must be an integer from 1 to 65535.")
  }

  const storage = env.MARKETPLACE_STORAGE || "json"
  const dataFolders = {
    json: "../../data/local/",
    mysql: "../../data/mysql/",
    "mysql-relational": "../../data/mysql-relational/",
  }
  if (!Object.hasOwn(dataFolders, storage)) {
    throw new Error(
      "MARKETPLACE_STORAGE must be json, mysql, or mysql-relational.",
    )
  }
  let mysql
  if (storage !== "json") {
    const mysqlPort = Number(env.MYSQL_PORT || 3306)
    if (!Number.isInteger(mysqlPort) || mysqlPort < 1 || mysqlPort > 65535) {
      throw new Error("MYSQL_PORT must be an integer from 1 to 65535.")
    }
    if (!env.MYSQL_DATABASE?.trim() || !env.MYSQL_USER?.trim()) {
      throw new Error("MySQL storage requires MYSQL_DATABASE and MYSQL_USER.")
    }
    mysql = {
      host: env.MYSQL_HOST || "127.0.0.1",
      port: mysqlPort,
      database: env.MYSQL_DATABASE,
      user: env.MYSQL_USER,
      password: env.MYSQL_PASSWORD,
    }
  }

  const provider = env.PRICE_ESTIMATION_PROVIDER || "ml"
  if (!["ml", "baseline", "api"].includes(provider)) {
    throw new Error("PRICE_ESTIMATION_PROVIDER must be ml, baseline or api.")
  }
  if (provider === "api") {
    const url = new URL(env.PRICE_ESTIMATION_API_URL)
    if (!["http:", "https:"].includes(url.protocol)) {
      throw new Error("PRICE_ESTIMATION_API_URL must be an HTTP or HTTPS URL.")
    }
  }

  return {
    host: env.API_HOST || "127.0.0.1",
    port,
    storage,
    mysql,
    payments: readPaymentConfig(env),
    dataDirectory: env.LOCAL_DATA_DIRECTORY
      ? path.resolve(env.LOCAL_DATA_DIRECTORY)
      : fileURLToPath(new URL(dataFolders[storage], import.meta.url)),
    pricing: {
      provider,
      apiUrl: env.PRICE_ESTIMATION_API_URL,
      apiKey: env.PRICE_ESTIMATION_API_KEY,
    },
  }
}
