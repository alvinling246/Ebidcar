import { fileURLToPath } from "node:url"
import path from "node:path"

function isLoopback(hostname) {
  return (
    ["localhost", "[::1]", "::1"].includes(hostname) ||
    /^127(?:\.\d{1,3}){3}$/.test(hostname ?? "")
  )
}

function readSiteOrigin(value, setting) {
  const url = URL.parse(value ?? "")
  if (
    !url ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    !(
      url.protocol === "https:" ||
      (url.protocol === "http:" && isLoopback(url.hostname))
    )
  )
    throw new Error(`${setting} must be an HTTPS or local HTTP site origin.`)
  return url
}

function readAccountEmail(env, host) {
  const provider = env.ACCOUNT_EMAIL_PROVIDER || "off"
  if (provider === "off") return undefined
  if (!["outbox", "resend"].includes(provider))
    throw new Error("ACCOUNT_EMAIL_PROVIDER must be off, outbox, or resend.")
  const origin = readSiteOrigin(env.ACCOUNT_APP_ORIGIN, "ACCOUNT_APP_ORIGIN")
  if (provider === "outbox") {
    if (
      env.NODE_ENV === "production" ||
      !isLoopback(host) ||
      !isLoopback(origin.hostname)
    )
      throw new Error(
        "The account email outbox is only available in local development.",
      )
    return { provider, appOrigin: origin.origin }
  }
  if (
    !env.RESEND_API_KEY?.trim() ||
    !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(env.ACCOUNT_EMAIL_FROM ?? "")
  )
    throw new Error(
      "Resend requires RESEND_API_KEY and an ACCOUNT_EMAIL_FROM address.",
    )
  return {
    provider,
    appOrigin: origin.origin,
    apiKey: env.RESEND_API_KEY,
    from: env.ACCOUNT_EMAIL_FROM,
  }
}

function readAccountSms(env) {
  if (!env.TWILIO_VERIFY_SERVICE_SID) return undefined
  if (
    !/^VA[a-f0-9]{32}$/i.test(env.TWILIO_VERIFY_SERVICE_SID) ||
    !/^SK[a-f0-9]{32}$/i.test(env.TWILIO_VERIFY_API_KEY_SID ?? "") ||
    !env.TWILIO_VERIFY_API_KEY_SECRET?.trim()
  )
    throw new Error(
      "Phone verification requires a Twilio Verify service SID and API key.",
    )
  return {
    serviceSid: env.TWILIO_VERIFY_SERVICE_SID,
    keySid: env.TWILIO_VERIFY_API_KEY_SID,
    keySecret: env.TWILIO_VERIFY_API_KEY_SECRET,
  }
}

function readPaymentConfig(env) {
  const provider = env.PAYMENT_PROVIDER || "demo"
  if (provider === "demo") return { provider }
  if (provider !== "stripe-sandbox")
    throw new Error("PAYMENT_PROVIDER must be demo or stripe-sandbox.")
  if (!/^sk_test_[a-zA-Z0-9]+$/.test(env.STRIPE_SECRET_KEY ?? ""))
    throw new Error("Stripe Sandbox requires a test STRIPE_SECRET_KEY.")
  if (!/^whsec_[a-zA-Z0-9]+$/.test(env.STRIPE_WEBHOOK_SECRET ?? ""))
    throw new Error("Stripe Sandbox requires STRIPE_WEBHOOK_SECRET.")
  const url = readSiteOrigin(env.STRIPE_APP_ORIGIN, "STRIPE_APP_ORIGIN")
  return {
    provider,
    secretKey: env.STRIPE_SECRET_KEY,
    webhookSecret: env.STRIPE_WEBHOOK_SECRET,
    appOrigin: url.origin,
  }
}

function readMarketReferenceFeed(env) {
  if (!env.MARKET_REFERENCE_FEED_URL) return undefined
  const url = URL.parse(env.MARKET_REFERENCE_FEED_URL)
  if (
    !url ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.hash
  )
    throw new Error("MARKET_REFERENCE_FEED_URL must be an HTTPS feed URL.")
  return { url: url.href, apiKey: env.MARKET_REFERENCE_FEED_API_KEY }
}

export function readConfig(env = process.env) {
  const host = env.API_HOST || "127.0.0.1"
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
  if (!["ml", "ml-demo", "baseline", "api"].includes(provider)) {
    throw new Error(
      "PRICE_ESTIMATION_PROVIDER must be ml, ml-demo, baseline or api.",
    )
  }
  if (provider === "api") {
    const url = new URL(env.PRICE_ESTIMATION_API_URL)
    if (!["http:", "https:"].includes(url.protocol)) {
      throw new Error("PRICE_ESTIMATION_API_URL must be an HTTP or HTTPS URL.")
    }
  }
  const photoVision = env.LISTING_PHOTO_VISION || "reference"
  if (!["reference", "ollama"].includes(photoVision))
    throw new Error("LISTING_PHOTO_VISION must be reference or ollama.")

  return {
    host,
    port,
    storage,
    mysql,
    payments: readPaymentConfig(env),
    accountEmail: readAccountEmail(env, host),
    accountSms: readAccountSms(env),
    photoVision,
    marketReferenceFeed: readMarketReferenceFeed(env),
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
