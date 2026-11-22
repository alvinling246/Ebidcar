import { createPriceEstimator } from "../server/services/priceEstimation.js"
import assert from "node:assert/strict"
import { once } from "node:events"
import test from "node:test"
import { io as connectSocket } from "socket.io-client"
import { createEbidcarServer } from "../server/createServer.js"

test("HTTP API and Socket.IO foundation", { timeout: 15000 }, async (t) => {
  const { httpServer, io } = createEbidcarServer({
    estimatePrice: createPriceEstimator({ provider: "baseline" }),
  })
  httpServer.listen(0, "127.0.0.1")
  await once(httpServer, "listening")
  t.after(() => new Promise((resolve) => io.close(resolve)))
  const url = `http://127.0.0.1:${httpServer.address().port}`

  await t.test("health and baseline estimate requests", async () => {
    assert.deepEqual(await (await fetch(`${url}/api/health`)).json(), {
      status: "ok",
      service: "ebidcar-api",
    })
    const response = await fetch(`${url}/api/price-estimates`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        brand: "Perodua",
        model: "Myvi",
        year: 2021,
        mileage: 38000,
      }),
    })
    assert.equal(response.status, 200)
    const estimate = await response.json()
    assert.equal(estimate.source, "baseline")
    assert.ok(estimate.start < estimate.low && estimate.low < estimate.high)
  })

  await t.test(
    "invalid bodies and unknown routes return JSON errors",
    async () => {
      for (const body of ["{broken", "{}"]) {
        const response = await fetch(`${url}/api/price-estimates`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        })
        assert.equal(response.status, 400)
        assert.equal(typeof (await response.json()).error, "string")
      }
      const response = await fetch(`${url}/api/unknown`)
      assert.equal(response.status, 404)
      assert.deepEqual(await response.json(), {
        error: "API endpoint not found.",
      })
    },
  )

  await t.test(
    "WebSocket clients can subscribe, change rooms and receive server events",
    async (t) => {
      const socket = connectSocket(url, {
        transports: ["websocket"],
        autoConnect: false,
        reconnection: false,
      })
      t.after(() => socket.disconnect())
      const ready = once(socket, "platform:ready")
      socket.connect()
      assert.equal((await ready)[0].bidding, "server-local-demo")

      const subscribe = (id) =>
        new Promise((resolve, reject) => {
          socket
            .timeout(2000)
            .emit("auction:subscribe", id, (error, response) =>
              error ? reject(error) : resolve(response),
            )
        })
      assert.equal((await subscribe("../invalid")).ok, false)
      assert.deepEqual(await subscribe("myvi-2021"), {
        ok: true,
        carId: "myvi-2021",
      })
      const received = once(socket, "auction:bid")
      io.to("auction:myvi-2021").emit("auction:bid", { amount: 47000 })
      assert.deepEqual((await received)[0], { amount: 47000 })

      await subscribe("axia-2023")
      const serverSocket = io.sockets.sockets.get(socket.id)
      assert.equal(serverSocket.rooms.has("auction:myvi-2021"), false)
      assert.equal(serverSocket.rooms.has("auction:axia-2023"), true)
    },
  )
})
