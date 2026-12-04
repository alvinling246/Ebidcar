import { useListingDraft } from "../../hooks/useListingDraft.js"
import { PriceEstimate } from "../../components/PriceEstimate.jsx"
import { useI18n } from "../../i18n/LanguageProvider.jsx"
import { Link, useNavigate, useParams } from "react-router"
import { useEffect, useState, useRef } from "react"
import { Upload, Check, Sparkles, FileText, CircleCheck } from "lucide-react"
import { useApp } from "../../hooks/useApp.js"
import { Card, Page, Title, btn, cx } from "../../components/ui.jsx"
import { FeeCard } from "../../components/trust.jsx"
import { rm, PREMIUM_FEE } from "../../data/demo.js"
import { VEHICLE_MODELS, MALAYSIAN_STATES } from "../../../shared/vehicles.js"
import { estimatePrice } from "../../services/api.js"
import { PhotoPicker } from "../../components/PhotoPicker.jsx"
import {
  DeclaredPhotoDetails,
  SellerPhotoCheck,
} from "../../components/ListingPhotoCheck.jsx"
import { BuyNowSettings } from "../../components/BuyNowSettings.jsx"
import { MarketPriceComparison } from "../../components/MarketPriceComparison.jsx"

const LISTING_INPUT =
  "h-12 w-full rounded-xl border border-line bg-white px-4 text-[15px]"

function ListingInput({
  k,
  label,
  type = "text",
  values,
  onChange,
  step,
  min,
  max,
}) {
  const { t: tr } = useI18n()

  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold">{tr(label)}</span>
      <input
        type={type}
        step={step}
        min={min}
        max={max}
        className={LISTING_INPUT}
        value={values[k]}
        onChange={(e) => onChange(k, e.target.value)}
      />
    </label>
  )
}

function ListingSelect({ k, label, opts, values, onChange, placeholder }) {
  const { t: tr } = useI18n()

  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold">{tr(label)}</span>
      <select
        className={LISTING_INPUT}
        value={values[k]}
        onChange={(e) => onChange(k, e.target.value)}
      >
        {placeholder && <option value="">{tr(placeholder)}</option>}
        {tr(
          opts.map((option) => (
            <option key={option} value={option}>
              {tr(option)}
            </option>
          )),
        )}
      </select>
    </label>
  )
}
export function EditListing() {
  const { id } = useParams()
  const { cars, rooms, mine, orders } = useApp()
  const { t } = useI18n()
  const listing = cars.find((car) => car.id === id)
  if (!listing?.moderation || !mine.includes(id))
    return <Page>{t("Listing not found.")}</Page>
  if (
    rooms[id]?.genuineBidCount > 0 ||
    ["pending", "paid"].includes(orders[id]?.status)
  )
    return (
      <Page>
        <p>
          {t(
            "A listing with customer bids or an active purchase cannot be revised for review.",
          )}
        </p>
        <Link to={`/seller/manage/${id}`} className={`${btn.ghost} mt-4`}>
          {t("Manage")}
        </Link>
      </Page>
    )
  return <CreateListing key={id} listing={listing} />
}
export function CreateListing({ listing: initialListing } = {}) {
  const { t: tr } = useI18n()
  const [listing] = useState(initialListing)

  const { publish, resubmit, flash, user } = useApp()
  const nav = useNavigate()
  const persistedDraft = useListingDraft(
    listing
      ? `${user?.id}:review:${listing.id}:${listing.moderation.revision}`
      : user?.id,
  )
  const defaults = {
    brand: "Perodua",
    model: "Myvi",
    variant: "1.5 AV",
    year: "2021",
    mileage: "38000",
    engine: "",
    state: "",
    trans: "Auto",
    fuel: "Petrol",
    location: "Shah Alam, Selangor",
    colour: "Ivory White",
    cond: "Excellent",
    accident: true,
    notes: "",
    dur: "3",
    start: "",
    reserve: "",
    ask: "",
    buyNowEnabled: false,
    buyNowPrice: "",
  }
  const initialForm = listing
    ? {
        brand: listing.brand,
        model: listing.model,
        variant: listing.variant,
        year: String(listing.year),
        mileage: String(listing.mileage),
        engine: String(listing.engineLitres ?? ""),
        state: listing.state ?? "",
        trans: listing.transmission,
        fuel: listing.fuel,
        location: listing.location,
        colour: listing.colour,
        cond: listing.condition,
        accident: listing.accidentFree,
        notes: listing.notes,
        dur: String(listing.endsIn / 86400),
        start: String(listing.startBid),
        reserve: String(listing.reserve),
        ask: String(listing.price),
        buyNowEnabled: listing.buyNowEnabled,
        buyNowPrice: String(listing.buyNowPrice ?? ""),
      }
    : {}
  const initialDraft = {
    form: initialForm,
    photos: listing?.photos ?? [],
    docs: {
      grant: listing?.docs.grant ?? false,
      tax: listing?.docs.roadTax ?? false,
      svc: listing?.docs.service ?? false,
    },
    step: 0,
    premium: false,
  }
  const savedDraft = {
    ...persistedDraft,
    update: (patch) =>
      persistedDraft.update((previous) => {
        const base = previous.updatedAt ? previous : initialDraft
        return {
          ...base,
          ...(typeof patch === "function" ? patch(base) : patch),
        }
      }),
  }
  const formDefaults = { ...defaults, ...initialForm }
  const f = { ...formDefaults, ...savedDraft.draft?.form }
  const step = savedDraft.draft?.step ?? 0
  const photos = savedDraft.draft?.photos ?? initialDraft.photos
  const setF = (value) =>
    savedDraft.update((previous) => ({
      form:
        typeof value === "function"
          ? value({ ...formDefaults, ...previous.form })
          : value,
    }))
  const setStep = (value) => savedDraft.update({ step: value })
  const setPhotos = (value) =>
    savedDraft.update((previous) => ({
      photos: typeof value === "function" ? value(previous.photos) : value,
    }))
  const [photosUploading, setPhotosUploading] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [submissionError, setSubmissionError] = useState(null)
  const submissionAlert = useRef(null)
  const showSubmissionError = (message) => setSubmissionError({ message })
  useEffect(() => {
    const notice = submissionAlert.current
    if (!submissionError || !notice) return
    notice.focus({ preventScroll: true })

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      notice.scrollIntoView({ block: "start", behavior: "instant" })
      return
    }

    const initialTop = window.scrollY
    const scrollMargin =
      Number.parseFloat(window.getComputedStyle(notice).scrollMarginTop) || 0
    const targetTop = Math.max(
      0,
      initialTop + notice.getBoundingClientRect().top - scrollMargin,
    )
    if (Math.abs(targetTop - initialTop) < 1) return

    // Some browsers skip native smooth scrolling even when requested.
    const durationMs = 540
    let startTime
    const glide = (time) => {
      startTime ??= time
      const progress = Math.min((time - startTime) / durationMs, 1)
      const eased = progress * progress * (3 - 2 * progress)
      window.scrollTo({
        top: initialTop + (targetTop - initialTop) * eased,
        behavior: "instant",
      })
      if (progress < 1) frame = window.requestAnimationFrame(glide)
    }
    let frame = window.requestAnimationFrame(glide)
    return () => window.cancelAnimationFrame(frame)
  }, [submissionError])
  const premium = savedDraft.draft?.premium ?? false
  const docs = savedDraft.draft?.docs ?? initialDraft.docs
  const setPremium = (value) =>
    savedDraft.update((previous) => ({
      premium: typeof value === "function" ? value(previous.premium) : value,
    }))
  const setDocs = (value) =>
    savedDraft.update((previous) => ({
      docs: typeof value === "function" ? value(previous.docs) : value,
    }))
  const [ai, setAi] = useState(null)
  const [loading, setLoading] = useState(false)
  const [estimateError, setEstimateError] = useState("")
  const estimateRequest = useRef(0)
  const set = (k, v) => {
    if (
      [
        "brand",
        "model",
        "year",
        "mileage",
        "engine",
        "state",
        "variant",
        "trans",
        "fuel",
        "location",
        "cond",
        "accident",
      ].includes(k)
    ) {
      estimateRequest.current++
      setAi(null)
      setLoading(false)
      setEstimateError("")
    }
    setF((p) => ({
      ...p,
      [k]: v,
      ...(k === "brand" ? { model: VEHICLE_MODELS[v][0] } : {}),
    }))
  }
  const steps = ["Car details", "Photos", "Condition", "Documents", "Pricing"]
  const suggest = async () => {
    const request = ++estimateRequest.current
    setLoading(true)
    setAi(null)
    setEstimateError("")
    try {
      const e = await estimatePrice({
        brand: f.brand,
        model: f.model,
        variant: f.variant,
        year: Number(f.year),
        mileage: Number(f.mileage),
        engineLitres: f.engine.trim() ? Number(f.engine) : undefined,
        state: f.state || undefined,
        transmission: f.trans,
        fuel: f.fuel,
        location: f.location,
        condition: f.cond,
        accidentFree: f.accident,
      })
      if (request === estimateRequest.current) setAi(e)
    } catch (error) {
      if (request === estimateRequest.current) setEstimateError(error.message)
    } finally {
      if (request === estimateRequest.current) setLoading(false)
    }
  }
  const doPublish = async () => {
    setSubmissionError(null)
    if (!photos.length) {
      showSubmissionError("Add at least one car photo or choose sample photos.")
      return
    }
    if (
      !f.engine.trim() ||
      !Number.isFinite(Number(f.engine)) ||
      Number(f.engine) <= 0 ||
      Number(f.engine) > 10
    ) {
      showSubmissionError(
        "Enter an engine size greater than 0 and at most 10 litres.",
      )
      return
    }
    if (!MALAYSIAN_STATES.includes(f.state)) {
      showSubmissionError("Choose a Malaysian state or federal territory.")
      return
    }
    if (
      [f.ask, f.start, f.reserve].some(
        (value) =>
          !value.trim() ||
          !Number.isFinite(Number(value)) ||
          Number(value) <= 0,
      )
    ) {
      showSubmissionError(
        "Enter your asking price, starting bid and reserve price.",
      )
      return
    }
    const car = {
      brand: f.brand,
      model: f.model,
      variant: f.variant,
      year: +f.year,
      price: Number(f.ask),
      buyNowEnabled: f.buyNowEnabled,
      buyNowPrice: f.buyNowEnabled ? Number(f.buyNowPrice) : null,
      startBid: Number(f.start),
      reserve: Number(f.reserve),
      mileage: +f.mileage,
      engineLitres: Number(f.engine),
      state: f.state,
      transmission: f.trans,
      fuel: f.fuel,
      location: f.location,
      endsIn: +f.dur * 86400,
      photos,
      colour: f.colour,
      owners: 1,
      condition: f.cond,
      accidentFree: f.accident,
      notes: f.notes,
      docs: {
        grant: docs.grant,
        roadTax: docs.tax,
        insurance: listing?.docs.insurance === true,
        service: docs.svc,
      },
    }
    const submittedDraft = savedDraft.draft
    setPublishing(true)
    try {
      const saved = listing
        ? await resubmit(listing.id, {
            ...car,
            expectedRevision: listing.moderation.revision,
          })
        : await publish(car)
      savedDraft.clear(submittedDraft)
      flash("Listing submitted for admin review.")
      nav(`/seller/manage/${saved.id}`)
    } catch (error) {
      if (error.status === 422) setStep(1)
      showSubmissionError(error.message)
    } finally {
      setPublishing(false)
    }
  }
  return (
    <Page>
      <Title
        title={tr(listing ? "Revise listing" : "Create listing")}
        sub={tr(
          "Submit your car details and photos for admin review. The auction starts after approval.",
        )}
      />
      <p role="status" className="mb-5 text-sm text-slate2">
        {tr(
          !savedDraft.saved
            ? "Draft could not be saved on this browser. Keep this page open to avoid losing changes."
            : savedDraft.draft
              ? "Draft saved on this browser. You can leave and continue later."
              : "Your changes will be saved automatically on this browser.",
        )}
      </p>
      {tr(
        submissionError && (
          <p
            role="alert"
            ref={submissionAlert}
            tabIndex={-1}
            className="mb-5 scroll-mt-24 rounded-xl bg-danger-50 p-4 text-sm text-danger"
          >
            {tr(submissionError.message)}
          </p>
        ),
      )}
      <ol className="mb-8 flex gap-2 overflow-x-auto">
        {tr(
          steps.map((s, i) => (
            <li
              key={s}
              className="flex flex-1 min-w-[110px] items-center gap-2.5"
            >
              <span
                className={cx(
                  "grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold",
                  i < step
                    ? "bg-fair text-white"
                    : i === step
                      ? "bg-navy text-white"
                      : "bg-white text-slate2 border border-line",
                )}
              >
                {tr(i < step ? <Check size={15} /> : i + 1)}
              </span>
              <span
                className={cx(
                  "text-sm font-semibold",
                  i === step ? "text-ink" : "text-slate2",
                )}
              >
                {tr(s)}
              </span>
            </li>
          )),
        )}
      </ol>
      <Card className="!p-6 sm:!p-8">
        {step === 0 && (
          <div className="grid gap-5 sm:grid-cols-2">
            <ListingSelect
              values={f}
              onChange={set}
              k="brand"
              label={tr("Brand")}
              opts={Object.keys(VEHICLE_MODELS)}
            />
            <ListingSelect
              values={f}
              onChange={set}
              k="model"
              label={tr("Model")}
              opts={VEHICLE_MODELS[f.brand]}
            />
            <ListingInput
              values={f}
              onChange={set}
              k="variant"
              label={tr("Variant")}
            />
            <ListingInput
              values={f}
              onChange={set}
              k="year"
              label={tr("Year")}
              type="number"
            />
            <ListingInput
              values={f}
              onChange={set}
              k="mileage"
              label={tr("Mileage (km)")}
              type="number"
            />
            <ListingInput
              values={f}
              onChange={set}
              k="engine"
              label={tr("Engine size (litres)")}
              type="number"
              step="0.1"
              min="0.1"
              max="10"
            />
            <ListingSelect
              values={f}
              onChange={set}
              k="state"
              label={tr("State / federal territory")}
              opts={MALAYSIAN_STATES}
              placeholder="Select a state"
            />
            <ListingSelect
              values={f}
              onChange={set}
              k="trans"
              label={tr("Transmission")}
              opts={["Auto", "Manual"]}
            />
            <ListingSelect
              values={f}
              onChange={set}
              k="fuel"
              label={tr("Fuel")}
              opts={["Petrol", "Hybrid", "Diesel"]}
            />
            <ListingInput
              values={f}
              onChange={set}
              k="colour"
              label={tr("Colour")}
            />
            <div className="sm:col-span-2">
              <ListingInput
                values={f}
                onChange={set}
                k="location"
                label={tr("Location")}
              />
            </div>
          </div>
        )}
        {tr(
          step === 1 && (
            <div className="space-y-4">
              <DeclaredPhotoDetails
                brand={f.brand}
                model={f.model}
                colour={f.colour}
              />
              <p className="text-sm text-slate2">
                {tr(
                  "Include a clear exterior photo showing the badge and body colour.",
                )}
              </p>
              <PhotoPicker
                photos={photos}
                onChange={setPhotos}
                onBusyChange={setPhotosUploading}
                disabled={publishing}
                allowSamples
              />
              <SellerPhotoCheck
                key={JSON.stringify([
                  user?.id,
                  listing?.id,
                  f.brand,
                  f.model,
                  f.colour,
                  photos,
                ])}
                brand={f.brand}
                model={f.model}
                colour={f.colour}
                photos={photos}
                listingId={listing?.id}
                disabled={publishing || photosUploading}
              />
            </div>
          ),
        )}
        {tr(
          step === 2 && (
            <div className="space-y-6">
              <div>
                <p className="mb-2 text-sm font-semibold">
                  {tr("Overall condition")}
                </p>
                <div className="flex flex-wrap gap-2">
                  {tr(
                    ["Excellent", "Good", "Fair", "Needs work"].map((c) => (
                      <button
                        key={c}
                        onClick={() => set("cond", c)}
                        className={cx(
                          "rounded-xl border-2 px-5 py-2.5 text-sm font-semibold",
                          f.cond === c
                            ? "border-navy bg-navy-50 text-navy"
                            : "border-line",
                        )}
                      >
                        {tr(c)}
                      </button>
                    )),
                  )}
                </div>
              </div>
              <label className="flex items-center gap-3 font-semibold">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-[#0b2a6b]"
                  checked={f.accident}
                  onChange={(e) => set("accident", e.target.checked)}
                />
                {tr("No accident or flood history")}
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold">
                  {tr("Notes for buyers")}
                </span>
                <textarea
                  rows={4}
                  value={f.notes}
                  onChange={(e) => set("notes", e.target.value)}
                  placeholder={tr(
                    "Service history, modifications, known issues…",
                  )}
                  className="w-full rounded-xl border border-line p-4 text-[15px]"
                />
              </label>
            </div>
          ),
        )}
        {tr(
          step === 3 && (
            <div className="space-y-4">
              <p className="text-sm text-slate2">
                {tr(
                  "Upload documents so buyers see a verification status. Ebidcar admins review within 24 hours.",
                )}
              </p>
              {tr(
                [
                  ["grant", "Vehicle grant (geran)"],
                  ["tax", "Road tax"],
                  ["svc", "Service records (optional)"],
                ].map(([k, l]) => (
                  <div
                    key={k}
                    className="flex items-center justify-between rounded-2xl border border-line p-4"
                  >
                    <div className="flex items-center gap-3">
                      <span className="grid h-11 w-11 place-items-center rounded-xl bg-navy-50 text-navy">
                        <FileText size={20} />
                      </span>
                      <div>
                        <p className="font-semibold">{tr(l)}</p>
                        <p className="text-xs text-slate2">
                          {tr(
                            docs[k]
                              ? `${k}-document.pdf · Pending review`
                              : "PDF or JPG, max 10 MB",
                          )}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => setDocs((p) => ({ ...p, [k]: !p[k] }))}
                      className={cx(
                        btn.ghost,
                        btn.sm,
                        docs[k] && "!border-fair !text-fair",
                      )}
                    >
                      {tr(
                        docs[k] ? (
                          <>
                            <Check size={14} />
                            {tr("Uploaded")}
                          </>
                        ) : (
                          <>
                            <Upload size={14} />
                            {tr("Upload")}
                          </>
                        ),
                      )}
                    </button>
                  </div>
                )),
              )}
            </div>
          ),
        )}
        {tr(
          step === 4 && (
            <div>
              <div className="rounded-2xl bg-navy-50 p-6">
                <button
                  onClick={suggest}
                  disabled={loading}
                  className={btn.primary}
                >
                  <Sparkles size={16} />
                  {tr(loading ? "Getting estimate…" : "Get price estimate")}
                </button>
                {tr(
                  estimateError && (
                    <p role="alert" className="mt-3 text-sm text-danger">
                      {tr(estimateError)}
                    </p>
                  ),
                )}
                {ai && <PriceEstimate estimate={ai} className="mt-5" />}
                <p className="mt-3 text-xs text-slate2">
                  {tr(
                    ai?.status === "insufficient_data"
                      ? "You can still submit with your own prices. Check the dated asking prices below if comparable listings are available."
                      : "Set your own asking price, starting bid and reserve. Estimates do not fill in or change these prices.",
                  )}
                </p>
              </div>
              <div className="mt-6 grid gap-5 sm:grid-cols-2">
                <ListingInput
                  values={f}
                  onChange={set}
                  k="start"
                  label={tr("Starting bid (RM)")}
                  type="number"
                />
                <ListingInput
                  values={f}
                  onChange={set}
                  k="reserve"
                  label={tr("Reserve price (RM) — hidden from buyers")}
                  type="number"
                />
                <ListingInput
                  values={f}
                  onChange={set}
                  k="ask"
                  label={tr("Asking price (RM)")}
                  type="number"
                />
                <ListingSelect
                  values={f}
                  onChange={set}
                  k="dur"
                  label={tr("Auction duration (days)")}
                  opts={["1", "3", "5", "7"]}
                />
              </div>
              <MarketPriceComparison
                className="mt-6"
                seller
                vehicle={{
                  brand: f.brand,
                  model: f.model,
                  year: Number(f.year),
                  variant: f.variant,
                  mileage: f.mileage === "" ? null : Number(f.mileage),
                  transmission: f.trans,
                  fuel: f.fuel,
                }}
                prices={[
                  {
                    id: "ask",
                    label: "Your asking price",
                    amount: Number(f.ask),
                  },
                  ...(f.buyNowEnabled
                    ? [
                        {
                          id: "buyNow",
                          label: "Your Buy Now price",
                          amount: Number(f.buyNowPrice),
                        },
                      ]
                    : []),
                  {
                    id: "start",
                    label: "Your starting price",
                    amount: Number(f.start),
                  },
                ]}
              />
              <BuyNowSettings
                enabled={f.buyNowEnabled}
                price={f.buyNowPrice}
                onEnabledChange={(enabled) =>
                  setF((previous) => ({ ...previous, buyNowEnabled: enabled }))
                }
                onPriceChange={(price) =>
                  setF((previous) => ({ ...previous, buyNowPrice: price }))
                }
                disabled={publishing}
              />
              <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-2xl border-2 border-line p-4 has-[:checked]:border-navy has-[:checked]:bg-navy-50">
                <input
                  type="checkbox"
                  className="mt-1 h-5 w-5 accent-[#0b2a6b]"
                  checked={premium}
                  onChange={(e) => setPremium(e.target.checked)}
                />
                <span>
                  <span className="block font-semibold">
                    {tr("Add premium promotion (")}
                    {tr(rm(PREMIUM_FEE))}
                    {tr(", optional)")}
                  </span>
                  <span className="text-sm text-slate2">
                    {tr(
                      "Featured placement for 7 days. Your basic listing stays free without it.",
                    )}
                  </span>
                </span>
              </label>
              <div className="mt-6">
                <FeeCard premium={premium} />
              </div>
              <p className="mt-3 text-sm font-semibold">
                {tr("Due when you publish: ")}
                {tr(premium ? rm(PREMIUM_FEE) : "RM 0")}
              </p>
            </div>
          ),
        )}
      </Card>
      <div className="mt-6 flex justify-between">
        <button
          disabled={!step || loading || photosUploading || publishing}
          onClick={() => setStep(step - 1)}
          className={btn.ghost}
        >
          {tr("Back")}
        </button>
        {tr(
          step < 4 ? (
            <button
              disabled={photosUploading || publishing}
              onClick={() => {
                if (step === 1 && !photos.length) {
                  showSubmissionError(
                    "Add at least one car photo or choose sample photos.",
                  )
                  return
                }
                setSubmissionError(null)
                setStep(step + 1)
              }}
              className={btn.primary}
            >
              {tr("Continue")}
            </button>
          ) : (
            <button
              disabled={loading || photosUploading || publishing}
              onClick={doPublish}
              className={btn.green}
            >
              <CircleCheck size={17} />
              {tr(
                publishing
                  ? "Saving listing…"
                  : listing
                    ? "Resubmit for review"
                    : "Submit for review",
              )}
            </button>
          ),
        )}
      </div>
    </Page>
  )
}
