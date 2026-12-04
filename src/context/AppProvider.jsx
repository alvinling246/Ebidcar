import { AppContext } from "./AppContext.js"
import { mkRooms } from "../data/demoState.js"
// Personal activity, accounts, auctions and orders come from the API.
import { useCallback, useEffect, useRef, useState } from "react"
import { cars as seedCars, rm } from "../data/demo.js"
import {
  getListings,
  createListing,
  updateListing,
  removeListing,
  resubmitListing,
  signIn,
  signUp,
  signOut,
  openConversation,
  postMessage,
  readConversation,
  submitMessageReport,
  saveFavourite,
  readNotifications,
  submitInspectionAction,
  reportInspectionProblem,
} from "../services/api.js"
import {
  submitBid,
  purchaseNow,
  auctionDemoAction,
  resetDemoBuyer,
} from "../services/api.js"
import { subscribeToMarketplace } from "../services/realtime.js"
import { initialAuction } from "../../shared/auctions.js"
import { canSell, canBuy } from "../../shared/accounts.js"

function useProvide() {
  const [user, setUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const userRef = useRef(null)
  const authEpoch = useRef(0)
  const [workspace, setWorkspace] = useState("buyer")
  const role = !user
    ? null
    : user.role === "admin"
      ? "admin"
      : workspace === "seller" && canSell(user)
        ? "seller"
        : "buyer"
  const ME = user?.id ?? null
  const [cars, setCars] = useState(seedCars)
  const [listingsLoading, setListingsLoading] = useState(true)
  const [listingsError, setListingsError] = useState("")
  const [rooms, setRooms] = useState(() => mkRooms(seedCars))
  const [adminReport, setAdminReport] = useState(null)
  const [now, setNow] = useState(Date.now())
  const [favs, setFavs] = useState([])
  const [compare, setCompare] = useState([])
  const [mine, setMine] = useState([])
  const [soldIds, setSoldIds] = useState([])
  const [draftIds, setDraftIds] = useState([])
  const [myBids, setMyBids] = useState({})
  const [notifs, setNotifs] = useState([])
  const [orders, setOrders] = useState({})
  const [paymentProvider, setPaymentProvider] = useState("demo")
  const [refunds, setRefunds] = useState([])
  const [offers, setOffers] = useState({})
  const [threads, setThreads] = useState({})
  const [strikes, setStrikes] = useState(0)
  const [chatLockUntil, setChatLockUntil] = useState(0)
  const [restrictedUntil, setRestrictedUntil] = useState(0)
  const [warnings, setWarnings] = useState(0)
  const [toast, setToast] = useState(null)
  const roomsRef = useRef(rooms)
  roomsRef.current = rooms
  const pendingFavourites = useRef(new Set())
  const snapshotRef = useRef(null)
  const serverOffsetRef = useRef(0)
  const expiryRequested = useRef(new Set())
  const flash = (t) => {
    setToast(t)
    setTimeout(() => setToast(null), 3200)
  }
  const restricted = restrictedUntil > now
  const chatLocked = chatLockUntil > now

  const acceptUser = useCallback((next) => {
    authEpoch.current++
    userRef.current = next
    setUser(next)
    setWorkspace(next?.role === "seller" ? "seller" : "buyer")
    snapshotRef.current = null
    setAdminReport(null)
    setMine([])
    setOrders({})
    setRefunds([])
    setOffers({})
    setMyBids({})
    setFavs([])
    setCompare([])
    setNotifs([])
    setThreads({})
    setRestrictedUntil(0)
    setWarnings(0)
    setStrikes(0)
    setChatLockUntil(0)
    setDraftIds([])
    setToast(null)
    expiryRequested.current.clear()
  }, [])
  const applySnapshot = useCallback(
    (result) => {
      if ((result.viewerId ?? null) !== (userRef.current?.id ?? null))
        acceptUser(result.user)
      const ME = result.viewerId
      setAuthLoading(false)
      setPaymentProvider(result.paymentProvider ?? "demo")
      serverOffsetRef.current = result.serverTime - Date.now()
      const previous = snapshotRef.current
      const sameRevision = result.revision === previous?.revision
      if (
        previous &&
        (result.revision < previous.revision ||
          (sameRevision && result.serverTime < previous.serverTime))
      )
        return
      snapshotRef.current = result
      if (
        !sameRevision ||
        result.adminReport?.date !== previous.adminReport?.date
      )
        setAdminReport(result.adminReport ?? null)
      if (sameRevision) return
      if (JSON.stringify(result.user) !== JSON.stringify(userRef.current)) {
        userRef.current = result.user
        setUser(result.user)
        if (!canSell(result.user)) setWorkspace("buyer")
      }
      setThreads(result.activity?.threads ?? {})
      setFavs(result.activity?.favourites ?? [])
      setNotifs(result.activity?.notifications ?? [])
      setStrikes(result.activity?.chatRestriction?.strikes ?? 0)
      setChatLockUntil(result.activity?.chatRestriction?.until ?? 0)
      setCars(result.listings)
      setRooms(result.rooms)
      setMine(result.managedIds)
      setSoldIds(
        result.listings
          .filter((car) => car.status === "sold")
          .map((car) => car.id),
      )
      setOrders(result.orders)
      setRefunds(result.refunds ?? [])
      setOffers(result.offers)
      const restriction = result.restrictions[ME]
      setRestrictedUntil(restriction?.until ?? 0)
      setWarnings(restriction?.warnings ?? 0)
      setMyBids(
        Object.fromEntries(
          Object.entries(result.rooms).flatMap(([id, room]) => {
            const own = room.bids
              .filter((bid) => bid.kind === "bid" && bid.who === ME)
              .at(-1)
            return own ? [[id, own.amount]] : []
          }),
        ),
      )
    },
    [acceptUser],
  )

  const refreshSnapshot = useCallback(
    async (options = {}) => {
      const epoch = authEpoch.current
      try {
        const result = await getListings(options)
        if (!options.signal?.aborted && epoch === authEpoch.current) {
          applySnapshot(result)
          setListingsError("")
        }
        return result
      } catch (error) {
        if (!options.signal?.aborted) setListingsError(error.message)
        throw error
      } finally {
        if (!options.signal?.aborted) {
          setListingsLoading(false)
          setAuthLoading(false)
        }
      }
    },
    [applySnapshot],
  )
  useEffect(() => {
    const controller = new AbortController()
    const sync = () => {
      void refreshSnapshot({ signal: controller.signal }).catch(() => {})
    }
    sync()
    const unsubscribe = subscribeToMarketplace(sync)
    const polling = setInterval(sync, 5000)
    return () => {
      controller.abort()
      unsubscribe()
      clearInterval(polling)
    }
  }, [refreshSnapshot])
  useEffect(() => {
    const timer = setInterval(
      () => setNow(Date.now() + serverOffsetRef.current),
      1000,
    )
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    const due = [
      ...Object.entries(rooms)
        .filter(([, room]) => !room.ended && room.endsAt <= now)
        .map(([id, room]) => `${id}:${room.endsAt}`),
      ...Object.values(orders)
        .filter((order) => order.status === "pending" && order.dueAt <= now)
        .map((order) => `${order.id}:${order.dueAt}`),
    ]
    if (due.some((key) => !expiryRequested.current.has(key))) {
      due.forEach((key) => expiryRequested.current.add(key))
      void refreshSnapshot().catch(() => {})
    }
  }, [now, rooms, orders, refreshSnapshot])

  async function requestAuction(request) {
    const epoch = authEpoch.current
    try {
      const result = await request()
      if (epoch === authEpoch.current) applySnapshot(result)
      return result
    } catch (error) {
      await refreshSnapshot().catch(() => {})
      flash(error.message)
      throw error
    }
  }
  const placeBid = async (carId, amount) => {
    if (!canBuy(userRef.current))
      throw new Error("Sign in as a buyer to place a bid.")
    if (restrictedUntil > Date.now())
      throw new Error("Bidding is temporarily restricted on your account.")
    await requestAuction(() => submitBid(carId, amount))
    flash(`Bid of ${rm(amount)} placed`)
    return true
  }
  const buyNow = async (carId, expectedPrice) => {
    if (!canBuy(userRef.current))
      throw new Error("Sign in as a buyer to reserve this car.")
    await requestAuction(() => purchaseNow(carId, expectedPrice))
    flash("Car reserved — deposit pending")
    return true
  }
  const runDemo = async (carId, action, fields = {}, message) => {
    try {
      const result = await requestAuction(() =>
        auctionDemoAction(carId, action, fields),
      )
      if (message) flash(message)
      return result
    } catch (error) {
      flash(error.message)
      return null
    }
  }
  const fastForward = (id) => runDemo(id, "end")
  const payDeposit = async (carId, method, simulateFail = false, orderId) => {
    const result = await runDemo(carId, "pay-deposit", {
      method,
      simulateFail,
      orderId,
    })
    const paid = result?.orders[carId]?.status === "paid"
    if (paid) flash("Demo deposit paid — the seller has been notified")
    return paid
  }
  const shortenDeposit = (carId) => runDemo(carId, "shorten-deposit")
  const appealTech = (carId) =>
    runDemo(
      carId,
      "appeal",
      {},
      "Demo deadline extended after technical appeal",
    )
  const clearRestriction = async () => {
    try {
      await requestAuction(() => resetDemoBuyer(ME))
    } catch (error) {
      flash(error.message)
    }
  }
  const relist = (carId) =>
    runDemo(carId, "relist", {}, "Car relisted — a new auction is live")
  const offerNext = (carId) =>
    runDemo(
      carId,
      "offer-next",
      {},
      "Offer sent to the next eligible customer bidder",
    )
  const respondOffer = (carId, accept) =>
    runDemo(carId, "respond-offer", { accept })

  const publish = async (input) => {
    const { listing } = await createListing(input)
    // Show the committed listing even if the following snapshot request fails.
    setCars((previous) =>
      previous.some((car) => car.id === listing.id)
        ? previous
        : [listing, ...previous],
    )
    setMine((previous) =>
      previous.includes(listing.id) ? previous : [listing.id, ...previous],
    )
    setRooms((previous) =>
      previous[listing.id]
        ? previous
        : { ...previous, [listing.id]: initialAuction(listing) },
    )
    await refreshSnapshot().catch(() => {})
    return listing
  }
  const markSold = async (id) => {
    await updateListing(id, {
      status: "sold",
      currentBid: roomsRef.current[id].bids.at(-1).amount,
    })
    await refreshSnapshot()
  }

  const deleteListing = async (id) => {
    await removeListing(id)
    setMine((p) => p.filter((x) => x !== id))
    setCars((p) => p.filter((x) => x.id !== id))
    setRooms((previous) => {
      const next = { ...previous }
      delete next[id]
      return next
    })
    setFavs((previous) => previous.filter((value) => value !== id))
    setCompare((previous) => previous.filter((value) => value !== id))
    setOrders((previous) => {
      const next = { ...previous }
      delete next[id]
      return next
    })
  }
  const updateCar = async (id, patch) => {
    const { listing } = await updateListing(id, patch)
    await refreshSnapshot()
    return listing
  }
  const toggle = (arr, set, id, max = 99) =>
    set((p) =>
      p.includes(id)
        ? p.filter((x) => x !== id)
        : p.length >= max
          ? p
          : [...p, id],
    )

  // ---- Transaction progress ----
  const advance = (carId) => runDemo(carId, "advance")
  const setConsent = (carId, who, value) =>
    runDemo(carId, "consent", { as: who, value })
  const contactUnlocked = (carId, buyer) => {
    const o = orders[carId]
    return (
      !!o &&
      o.buyer === buyer &&
      o.status === "paid" &&
      o.step >= 4 &&
      o.buyerConsent &&
      o.sellerConsent
    )
  }

  async function requestActivity(request) {
    const epoch = authEpoch.current
    try {
      const result = await request()
      if (epoch !== authEpoch.current)
        throw new Error("Your account changed. Please try again.")
      applySnapshot(result.snapshot)
      return result
    } catch (error) {
      if (epoch === authEpoch.current) {
        await refreshSnapshot().catch(() => {})
        flash(error.message)
      }
      throw error
    }
  }
  const openThread = async (carId) =>
    (await requestActivity(() => openConversation(carId))).threadId
  const markRead = (tid, through) =>
    requestActivity(() => readConversation(tid, through))
  const sendMessage = async (tid, text, clientMessageId) =>
    (await requestActivity(() => postMessage(tid, text, clientMessageId)))
      .result
  const reportMessage = async (tid, mid, reason) => {
    await requestActivity(() => submitMessageReport(tid, mid, reason))
    flash("Message reported successfully.")
  }
  const markNotificationsRead = (id = "all", audience) =>
    requestActivity(() => readNotifications(id, audience))
  const toggleFavourite = async (id) => {
    if (!canBuy(userRef.current)) {
      flash("Sign in to save favourites.")
      return
    }
    const key = `${userRef.current.id}:${id}`
    if (pendingFavourites.current.has(key)) return
    pendingFavourites.current.add(key)
    try {
      await requestActivity(() => saveFavourite(id, !favs.includes(id)))
    } catch {
      /* The authoritative state and error toast are restored above. */
    } finally {
      pendingFavourites.current.delete(key)
    }
  }
  const unreadFor = (as) =>
    Object.values(threads)
      .filter((t) => (as === "seller" ? t.sellerId === ME : t.buyer === ME))
      .reduce((s, t) => s + t.unread[as], 0)

  return {
    role,
    user,
    authLoading,
    workspace,
    setWorkspace: (next) =>
      setWorkspace(
        next === "seller" && canSell(userRef.current) ? "seller" : "buyer",
      ),
    refreshAccount: refreshSnapshot,
    login: async (input, register = false) => {
      const result = await (register ? signUp(input) : signIn(input))
      acceptUser(result.user)
      await refreshSnapshot().catch(() => {})
      return result.user
    },
    logout: async () => {
      await signOut()
      acceptUser(null)
      await refreshSnapshot().catch(() => {})
    },
    cars,
    listingsLoading,
    listingsError,
    rooms,
    adminReport: role === "admin" ? adminReport : null,
    now,
    orders,
    paymentProvider,
    refunds,
    inspect: (carId, orderId, action, fields = {}) =>
      requestAuction(() =>
        submitInspectionAction(carId, { ...fields, orderId, action }),
      ),
    reportInspection: (carId, orderId, description, files) =>
      requestAuction(() =>
        reportInspectionProblem(carId, orderId, description, files),
      ),
    buyNow,
    payDeposit,
    shortenDeposit,
    appealTech,
    favs,
    compare,
    mine,
    soldIds,
    draftIds,
    setDraftIds,
    myBids,
    notifs,
    markNotificationsRead,
    toast,
    flash,
    placeBid,
    fastForward,
    publish,
    resubmit: async (id, input) =>
      (await requestActivity(() => resubmitListing(id, input))).listing,
    markSold,
    deleteListing,
    ME,
    offers,
    relist,
    offerNext,
    respondOffer,
    advance,
    setConsent,
    contactUnlocked,
    restricted,
    restrictedUntil,
    warnings,
    clearRestriction,
    threads,
    openThread,
    markRead,
    sendMessage,
    reportMessage,
    unreadFor,
    chatLocked,
    chatLockUntil,
    strikes,
    toggleFav: toggleFavourite,
    toggleCompare: (id) => {
      if (!compare.includes(id) && compare.length >= 3)
        flash("Compare up to 3 cars")
      toggle(compare, setCompare, id, 3)
    },
    updateCar,
    setReserve: (id, reserve) => updateCar(id, { reserve }),
    extend: (id, h) =>
      updateCar(id, {
        endsAt: Math.max(Date.now(), roomsRef.current[id].endsAt) + h * 3600000,
      }),
  }
}

export function AppProvider({ children }) {
  const v = useProvide()
  return <AppContext.Provider value={v}>{children}</AppContext.Provider>
}
