import { randomBytes } from "node:crypto"
import { createConnection } from "node:net"
import { readConfig } from "../server/config/env.js"
import { createRepository } from "../server/repositories/createRepository.js"
import { AccountService } from "../server/services/accounts.js"

const [command, first, second, ...name] = process.argv.slice(2)
const config = readConfig()
const localHost =
  { "0.0.0.0": "127.0.0.1", "::": "::1" }[config.host] ?? config.host
const running = await new Promise((resolve) => {
  const socket = createConnection({ host: localHost, port: config.port })
  const finish = (value) => {
    socket.destroy()
    resolve(value)
  }
  socket.once("connect", () => finish(true))
  socket.once("error", () => finish(false))
  socket.setTimeout(1000, () => finish(true))
})
let repository
try {
  if (running)
    throw new Error(
      "Stop the API server before running local account management for this workspace.",
    )
  repository = createRepository(config)
  const accounts = new AccountService(repository)
  if (command === "create" && first && second && name.length) {
    if (first === "seller")
      throw new Error(
        "Create a normal buyer account, then approve its seller application through the admin queue.",
      )
    const password = randomBytes(24).toString("base64url")
    const user = await accounts.register(
      { role: first, email: second, name: name.join(" "), password },
      { administrator: true },
    )
    console.log(
      `Created ${user.role} account: ${user.email}\nTemporary password: ${password}\nChange this password after logging in.`,
    )
  } else if (command === "reset-password" && first) {
    const password = randomBytes(24).toString("base64url")
    await accounts.resetPassword(first, password)
    console.log(
      `Password reset; all sessions revoked.\nTemporary password: ${password}\nChange this password after logging in.`,
    )
  } else if (command === "claim-legacy" && first) {
    console.log(
      `Assigned ${await accounts.claimLegacy(first)} legacy demo-seller listings to ${first}.`,
    )
  } else
    throw new Error(
      'Usage: npm run accounts -- create <buyer|admin> <email> "Full name" | reset-password <email> | claim-legacy <approved-seller-email>',
    )
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  await repository?.close?.()
}
