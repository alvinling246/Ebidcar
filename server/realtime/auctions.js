// Writes use HTTP so disconnected clients never queue bids for replay. Socket.IO
// invalidates marketplace snapshots after committed, serialized backend changes.
export function registerAuctionEvents(io) {
  io.on("connection", (socket) => {
    socket.emit("platform:ready", {
      service: "ebidcar-api",
      bidding: "server-local-demo",
    })

    socket.on("auction:subscribe", async (carId, acknowledge) => {
      if (typeof acknowledge !== "function") return
      if (typeof carId !== "string" || !/^[a-z0-9-]{1,80}$/.test(carId)) {
        acknowledge({ ok: false, error: "Invalid auction ID." })
        return
      }
      // Each connection watches one auction. Reconnects explicitly subscribe again.
      for (const room of socket.rooms) {
        if (room.startsWith("auction:")) await socket.leave(room)
      }
      await socket.join(`auction:${carId}`)
      acknowledge({ ok: true, carId })
    })
  })
}
