import { useApp } from "./useApp.js"
export const useCountdown = (endsAt) => {
  const { now } = useApp()
  const s = Math.max(0, Math.floor((endsAt - now) / 1000))
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    sec = s % 60
  const p = (n) => String(n).padStart(2, "0")
  return {
    s,
    label:
      h >= 24
        ? `${Math.floor(h / 24)}d ${h % 24}h`
        : h > 0
          ? `${h}:${p(m)}:${p(sec)}`
          : `${p(m)}:${p(sec)}`,
    urgent: s < 900,
    over: s === 0,
  }
}
