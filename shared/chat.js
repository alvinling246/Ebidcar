export const REPORT_REASONS = [
  "Spam or scam",
  "Harassment or abusive language",
  "Trying to move the deal off the platform",
  "Misleading information about the car",
  "Something else",
]
export function checkMessage(text, unlocked) {
  if (unlocked) return { level: "ok" }
  const squashed = text.replace(/[\s\-().]/g, "")
  if (
    /[\w.+-]+\s*(@|\(at\)|\[at\])\s*[\w-]+\s*(\.|\(dot\)|\[dot\])\s*[a-z]{2,}/i.test(
      text,
    )
  )
    return { level: "block", kind: "email", label: "an email address" }
  if (/(\+?60|0)1\d{8,9}/.test(squashed) || /\d{9,}/.test(squashed))
    return { level: "block", kind: "phone", label: "a phone number" }
  if (
    /(wa\.me|t\.me|https?:\/\/|www\.|instagram\.com|facebook\.com|fb\.com)/i.test(
      text,
    )
  )
    return { level: "block", kind: "link", label: "an external link" }
  if (
    /\b(whatsapp|whatsap|wassap|wasap|telegram|wechat|signal app|call me|text me|dm me|ping me)\b/i.test(
      text,
    )
  )
    return {
      level: "flag",
      label: "a request to move the conversation to another app",
    }
  return { level: "ok" }
}
export const WARNING =
  "To protect users and keep transactions secure, please communicate through the platform before completing the required auction steps."
