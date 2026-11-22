import { io } from "socket.io-client"

export function subscribeToMarketplace(onChange, onConnection = () => {}) {
  const socket = io({ autoConnect: false })
  socket.on("connect", () => {
    onConnection(true)
    onChange()
  })
  socket.on("disconnect", () => onConnection(false))
  socket.on("connect_error", () => onConnection(false))
  socket.on("marketplace:changed", onChange)
  socket.connect()
  return () => {
    socket.removeAllListeners()
    socket.disconnect()
  }
}

// Optional room subscription retained for future per-auction event payloads.
// Current screens refresh authoritative HTTP snapshots on marketplace:changed.
// Returns cleanup suitable for a React effect; each consumer owns its connection.
export function subscribeToAuction(carId, onBid, onError = () => {}) {
  const socket = io({ autoConnect: false })
  socket.on("connect", () => {
    socket.timeout(5000).emit("auction:subscribe", carId, (error, result) => {
      if (error || !result?.ok)
        onError(
          new Error(result?.error || "Could not subscribe to the auction."),
        )
    })
  })
  socket.on("auction:bid", onBid)
  socket.on("connect_error", onError)
  socket.connect()

  return () => {
    socket.removeAllListeners()
    socket.disconnect()
  }
}
