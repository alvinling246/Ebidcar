import { useI18n } from "../i18n/LanguageProvider.jsx"
import { RouterProvider } from "react-router"
import { router } from "./router.jsx"
import { AppProvider } from "../context/AppProvider.jsx"
import { useApp } from "../hooks/useApp.js"

function MarketplaceRouter() {
  const { t: tr } = useI18n()

  const { listingsLoading, listingsError } = useApp()
  if (listingsLoading)
    return (
      <main className="grid min-h-screen place-items-center px-6">
        <p role="status" className="text-lg font-semibold text-navy">
          {tr("Loading Ebidcar listings…")}
        </p>
      </main>
    )
  return (
    <>
      {listingsError && (
        <div
          role="alert"
          className="bg-hot-50 px-5 py-3 text-center text-sm text-hot"
        >
          {tr(
            "Marketplace updates are unavailable. Transactions require the local API. ",
          )}
          {tr(listingsError)}
          {tr(" ")}
          <button
            onClick={() => window.location.reload()}
            className="ml-2 font-bold underline"
          >
            {tr("Retry")}
          </button>
        </div>
      )}
      <RouterProvider router={router} />
    </>
  )
}
export default function App() {
  return (
    <AppProvider>
      <MarketplaceRouter />
    </AppProvider>
  )
}
