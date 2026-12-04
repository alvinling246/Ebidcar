import { fileURLToPath, URL } from "node:url"
import { defineConfig, loadEnv } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "")
  const apiTarget = `http://127.0.0.1:${process.env.API_PORT || env.API_PORT || 3001}`
  const serverOptions = {
    host: "0.0.0.0",
    port: Number(process.env.PORT || env.PORT || 8443),
    strictPort: true,
    proxy: {
      "/api": { target: apiTarget },
      "/uploads": { target: apiTarget },
      "/socket.io": { target: apiTarget, ws: true },
    },
  }

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    },
    server: {
      ...serverOptions,
      fs: {
        deny: [
          ".env",
          ".env.*",
          "*.{crt,pem,key,p12,pfx,cer,der}",
          ".npmrc",
          ".yarnrc.yml",
          "**/.git/**",
          "**/account-mail-outbox/**",
          "**/marketplace.json",
          "**/marketplace.v1.backup.json",
        ],
      },
    },
    preview: serverOptions,
  }
})
