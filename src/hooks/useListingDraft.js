import { useMemo, useSyncExternalStore } from "react"
import { createDraftStore } from "../utils/listingDraft.js"

const stores = new Map()
function storeFor(accountId) {
  if (typeof window === "undefined" || !accountId)
    return createDraftStore(null, null)
  if (!stores.has(accountId)) {
    let storage
    try {
      storage = window.localStorage
    } catch {
      /* Report failure when saving. */
    }
    stores.set(accountId, createDraftStore(accountId, storage))
  }
  return stores.get(accountId)
}
export function useListingDraft(accountId) {
  const store = useMemo(() => storeFor(accountId), [accountId])
  const state = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  )
  return {
    ...state,
    update: (patch) => store.update(patch, state.generation),
    clear: store.clear,
  }
}
