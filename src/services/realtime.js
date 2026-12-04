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
