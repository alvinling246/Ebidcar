import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import path from "node:path"
import sharp from "sharp"
import { isUploadedPhoto } from "../../shared/photos.js"
import { VEHICLE_MODELS } from "../../shared/vehicles.js"
import { listingPhotoReferences } from "../data/listingPhotoReferences.js"

export const PHOTO_VISION_MODEL = "qwen3-vl:2b-instruct"
const VISION_DEADLINE_MS = 45000
const MAX_VISION_PHOTOS = 2
const badgeKey = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, "")
const modelBadges = new Map(
  Object.entries(VEHICLE_MODELS).flatMap(([brand, models]) =>
    models.map((model) => [badgeKey(model), { brand, model }]),
  ),
)
const colours = [
  "Black",
  "White",
  "Grey",
  "Silver",
  "Red",
  "Blue",
  "Green",
  "Yellow",
  "Orange",
  "Brown",
  "Beige",
  "Purple",
  "Gold",
]
const colourNames = new Map([
  ...colours.map((colour) => [colour.toLowerCase(), colour]),
  ["gray", "Grey"],
  ["maroon", "Red"],
  ["burgundy", "Red"],
  ["navy", "Blue"],
  ["ivory", "White"],
  ["hitam", "Black"],
  ["putih", "White"],
  ["kelabu", "Grey"],
  ["perak", "Silver"],
  ["merah", "Red"],
  ["biru", "Blue"],
  ["hijau", "Green"],
  ["kuning", "Yellow"],
  ["jingga", "Orange"],
  ["coklat", "Brown"],
  ["ungu", "Purple"],
  ["emas", "Gold"],
  ["黑", "Black"],
  ["白", "White"],
  ["灰", "Grey"],
  ["银", "Silver"],
  ["红", "Red"],
  ["蓝", "Blue"],
  ["绿", "Green"],
  ["黄", "Yellow"],
  ["橙", "Orange"],
  ["棕", "Brown"],
  ["紫", "Purple"],
  ["金色", "Gold"],
])

function mainPaint(value) {
  const names = new Set(
    value
      .toLowerCase()
      .match(/[a-z]+|金色|[黑白灰银红蓝绿黄橙棕紫]/g)
      ?.flatMap((word) => {
        const colour = colourNames.get(word)
        return colour ? [colour] : []
      }),
  )
  return names.size === 1 ? names.values().next().value : null
}

function comparePhoto(photoIndex, observed, expected, evidence) {
  const findings = []
  const identityKnown = VEHICLE_MODELS[observed.brand]?.includes(observed.model)
  const sameVehicle =
    identityKnown &&
    observed.brand === expected.brand &&
    observed.model === expected.model
  if (identityKnown && !sameVehicle)
    findings.push({
      photoIndex,
      field: "vehicle",
      observed: `${observed.brand} ${observed.model}`,
      evidence,
    })
  const adjacentShades = ["Black", "Grey", "Silver"]
  const similar =
    evidence === "vision" &&
    adjacentShades.includes(expected.colour) &&
    adjacentShades.includes(observed.colour)
  if (
    expected.colour &&
    observed.colour &&
    observed.colour !== expected.colour &&
    !similar
  )
    findings.push({
      photoIndex,
      field: "colour",
      observed: observed.colour,
      evidence,
    })
  return {
    findings,
    matched:
      sameVehicle &&
      Boolean(expected.colour) &&
      observed.colour === expected.colour,
  }
}

const visionPhotoSchema = {
  type: "object",
  additionalProperties: false,
  required: ["exterior", "modelBadge", "colour"],
  properties: {
    exterior: { type: "boolean" },
    modelBadge: { type: "string", maxLength: 32 },
    colour: { type: "string", enum: ["", ...colours] },
  },
}

async function inspectInOllama(photos, fetchImpl) {
  const images = await Promise.all(
    photos.map(async ({ bytes }) => {
      const jpeg = await sharp(bytes, { limitInputPixels: 3000000 })
        .resize({
          width: 704,
          height: 704,
          fit: "inside",
          withoutEnlargement: true,
        })
        .jpeg({ quality: 78 })
        .toBuffer()
      return jpeg.toString("base64")
    }),
  )
  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["photos"],
    properties: {
      photos: {
        type: "array",
        minItems: photos.length,
        maxItems: photos.length,
        items: visionPhotoSchema,
      },
    },
  }
  const response = await fetchImpl("http://127.0.0.1:11434/api/chat", {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(VISION_DEADLINE_MS),
    body: JSON.stringify({
      model: PHOTO_VISION_MODEL,
      stream: false,
      keep_alive: "15m",
      format: schema,
      options: { temperature: 0, num_ctx: 4096, num_predict: 240 },
      messages: [
        {
          role: "user",
          content: [
            `Inspect the ${photos.length} Malaysian used-car photos. Return one object per image in order.`,
            "Mark exterior true only when the main car's exterior is clearly visible.",
            "For modelBadge, transcribe only the model name actually printed in readable lettering on that car's exterior. Ignore plates, logos, trim labels and text elsewhere. Use an empty string if there is no readable model name. Never infer a model from the shape.",
            "Report the main body paint. Ignore the roof, windows, reflections, other cars and background. Use an empty string when uncertain.",
            "For interiors, parts or unclear images, mark exterior false and use empty strings for all labels.",
          ].join(" "),
          images,
        },
      ],
    }),
  })
  if (!response.ok) return []
  const { message } = await response.json()
  if (typeof message?.content !== "string" || message.content.length > 5000)
    return []
  const { photos: result } = JSON.parse(message.content)
  if (!Array.isArray(result) || result.length !== photos.length) return []
  return result.flatMap((row, index) => {
    if (
      row?.exterior !== true ||
      typeof row.modelBadge !== "string" ||
      row.modelBadge.length > 32 ||
      typeof row.colour !== "string"
    )
      return []
    return [
      {
        photoIndex: photos[index].photoIndex,
        ...modelBadges.get(badgeKey(row.modelBadge)),
        colour: colours.includes(row.colour) ? row.colour : "",
      },
    ]
  })
}

export function createListingPhotoCheck({
  directory,
  useOllama = false,
  fetchImpl = fetch,
  references = listingPhotoReferences,
}) {
  const visionCache = new Map()
  let runningVision = false

  async function visionObservations(photos) {
    const key = photos
      .map(({ digest, photoIndex }) => `${photoIndex}:${digest}`)
      .join("/")
    if (visionCache.has(key)) return visionCache.get(key)
    if (runningVision || !photos.length) return []
    runningVision = true
    try {
      const request = inspectInOllama(photos, fetchImpl).catch(() => [])
      visionCache.set(key, request)
      const result = await request
      if (!result.length) visionCache.delete(key)
      if (visionCache.size > 32)
        visionCache.delete(visionCache.keys().next().value)
      return result
    } finally {
      runningVision = false
    }
  }

  return async ({ brand, model, colour, photos }) => {
    const expected = { brand, model, colour: mainPaint(colour) }
    const findings = []
    const unrecognised = []
    let matched = false
    for (const [photoIndex, photo] of photos.entries()) {
      if (!isUploadedPhoto(photo)) continue
      const bytes = await readFile(
        path.join(directory, path.basename(photo)),
      ).catch(() => null)
      if (!bytes) continue
      const digest = createHash("sha256").update(bytes).digest("hex")
      const reference = references.get(digest)
      if (reference) {
        const result = comparePhoto(
          photoIndex,
          reference,
          expected,
          "reference",
        )
        findings.push(...result.findings)
        matched ||= result.matched
      } else if (useOllama && unrecognised.length < MAX_VISION_PHOTOS) {
        unrecognised.push({ photoIndex, bytes, digest })
      }
    }
    if (findings.length) return { status: "mismatch", findings }
    for (const observed of await visionObservations(unrecognised)) {
      const result = comparePhoto(
        observed.photoIndex,
        observed,
        expected,
        "vision",
      )
      findings.push(...result.findings)
      matched ||= result.matched
    }
    const status = findings.length
      ? "possible_mismatch"
      : matched
        ? "no_mismatch_detected"
        : "manual_review"
    return { status, findings }
  }
}
