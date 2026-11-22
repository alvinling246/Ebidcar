import { fileURLToPath, URL } from "node:url"
import { defineConfig, loadEnv } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "")
  const apiTarget = `http://127.0.0.1:${process.env.API_PORT || env.API_PORT || 3001}`

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    },
    server: {
      host: "0.0.0.0",
      port: Number(process.env.PORT || env.PORT || 8443),
      strictPort: true,
      proxy: {
        "/api": { target: apiTarget },
        "/uploads": { target: apiTarget },
        "/socket.io": { target: apiTarget, ws: true },
      },
    },
    preview: {
      host: "0.0.0.0",
      port: Number(process.env.PORT || env.PORT || 8443),
      strictPort: true,
      proxy: {
        "/api": { target: apiTarget },
        "/uploads": { target: apiTarget },
        "/socket.io": { target: apiTarget, ws: true },
      },
    },
  }
})
