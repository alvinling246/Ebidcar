import { useI18n } from "../i18n/LanguageProvider.jsx"
export function BuyNowSettings({
  enabled,
  price,
  onEnabledChange,
  onPriceChange,
  disabled = false,
  locked = false,
}) {
  const { t: tr } = useI18n()

  return (
    <div className="mt-5 rounded-2xl border border-line p-4">
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 h-5 w-5 accent-[#0b2a6b]"
          checked={enabled}
          disabled={disabled || locked}
          onChange={(event) => onEnabledChange(event.target.checked)}
        />
        <span>
          <span className="block font-semibold">
            {tr("Offer Buy Now before the first customer bid")}
          </span>
          <span className="text-sm text-slate2">
            {tr(
              "Customers can reserve the car at your fixed price. Buy Now closes permanently for this auction after the first customer bid.",
            )}
          </span>
        </span>
      </label>
      {tr(
        enabled && (
          <label className="mt-4 block">
            <span className="mb-1.5 block text-sm font-semibold">
              {tr("Buy Now price (RM)")}
            </span>
            <input
              type="number"
              min="1"
              step="1"
              className="h-12 w-full rounded-xl border border-line bg-white px-4 tabular-nums disabled:bg-canvas"
              value={price}
              onChange={(event) => onPriceChange(event.target.value)}
              disabled={disabled || locked}
            />
            <span className="mt-1 block text-xs text-slate2">
              {tr(
                "Set a price above the starting price and at least the reserve price. This is separate from your asking price.",
              )}
            </span>
          </label>
        ),
      )}
      {tr(
        locked && (
          <p className="mt-3 text-sm font-semibold text-hot">
            {tr(
              "These terms are locked once a customer bids or the auction closes.",
            )}
          </p>
        ),
      )}
    </div>
  )
}
