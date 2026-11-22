# Interface languages

Buyers and sellers can use the globe selector in the top bar to choose **English**, **中文 (Simplified Chinese)** or **Bahasa Melayu**. The selector is also available before signing in. Switching language updates the interface without reloading or signing the user out.

The preference is stored per browser using `ebidcar.language.v1`, retained across refreshes and role changes, and synchronized across tabs. New browsers default to English. If local storage is blocked, switching still works for the current session. This setting is independent of marketplace JSON and does not require MySQL.

Navigation, sign-in, buyer filters, vehicle details, bidding and reservation screens, seller forms, gallery controls, comparison panels, deposit/transaction interfaces, common errors and auction rules use the shared catalogue. Dates use Malaysian locales and the existing Malaysia time zone rules. Prices and source observations remain the original MYR values.

Vehicle brands/models, seller identities, seller-authored notes, messages, source reference notes and stored records remain in their original language. Canonical dropdown values such as `Auto`, `Petrol`, `Excellent` and role IDs remain unchanged when their displayed labels are translated. Admin-only page content has not been comprehensively localized; shared navigation and components support the selector there too. Unknown/new messages fall back to their original English copy.

## Maintenance

- `src/i18n/LanguageProvider.jsx` provides `language`, `locale`, `setLanguage` and `t` through React context. `src/main.jsx` places it above the app; changing the language does not remount auction/account state.
- `src/components/LanguageSelector.jsx` renders the accessible native select in the responsive top bar.
- `src/i18n/messages.js` maps original English messages to `[Simplified Chinese, Malay]`. Add both translations together. `{0}`, `{1}` and other numbered placeholders must be retained; Chinese and Malay may reorder them.
- Components use `const { t: tr } = useI18n()` and translate at display boundaries. Never translate API payloads, property IDs, CSS classes, routes or form values. Explicit option values preserve server vocabulary.
- `src/i18n/translate.js` performs exact message lookup and matches catalogued dynamic templates. It preserves numbers/React elements, uses English fallback, does not inject HTML, and bounds its translation cache. There is no external translation service, new runtime dependency, or page-wide DOM text replacement.
- For dates, pass `locale` to `fmtEnd` / `fmtTime`. Formatting does not change stored timestamps.

Tests cover preference persistence/failure fallback, catalogue completeness and placeholder integrity, dynamic values, translated buyer/seller screen rendering, native form values, source prices, preserved user text, and selected language options in the top bar. Interactive browser verification remains separate from the automated checks.
