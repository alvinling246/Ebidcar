export async function apiRequest(path, options = {}) {
  let response
  try {
    response = await fetch(`/api${path}`, {
      ...options,
      credentials: "same-origin",
      headers: {
        "X-Ebidcar-Request": "1",
        ...(options.body instanceof FormData
          ? {}
          : { "Content-Type": "application/json" }),
        ...options.headers,
      },
      signal: options.signal ?? AbortSignal.timeout(15000),
    })
  } catch {
    throw new Error(
      "Cannot reach the Ebidcar API. Check that the server is running.",
    )
  }
  if (response.status === 204) return null
  const body = await response.json().catch(() => null)
  if (!response.ok)
    throw Object.assign(
      new Error(body?.error || "The request could not be completed."),
      { status: response.status },
    )
  if (!body) throw new Error("The API returned an invalid response.")
  return body
}

export const estimatePrice = (vehicle) =>
  apiRequest("/price-estimates", {
    method: "POST",
    body: JSON.stringify(vehicle),
  })

export const getListings = (options) => apiRequest("/listings", options)
export const auctionReportUrl = "/api/admin/reports/auctions.csv"
export const startDepositCheckout = (carId, orderId) =>
  apiRequest(`/auctions/${encodeURIComponent(carId)}/checkout`, {
    method: "POST",
    body: JSON.stringify({ orderId }),
  })
export const submitInspectionAction = (carId, input) =>
  apiRequest(`/auctions/${encodeURIComponent(carId)}/inspection`, {
    method: "POST",
    body: JSON.stringify(input),
  })
export function reportInspectionProblem(carId, orderId, description, files) {
  const form = new FormData()
  form.append("orderId", orderId)
  form.append("description", description)
  for (const file of files) form.append("evidence", file)
  return apiRequest(
    `/auctions/${encodeURIComponent(carId)}/inspection/report`,
    { method: "POST", body: form },
  )
}
export const getInspectionCases = (options) =>
  apiRequest("/admin/inspection-disputes", options)
export const reviewInspectionCase = (carId, input) =>
  apiRequest(`/admin/inspection-disputes/${encodeURIComponent(carId)}`, {
    method: "POST",
    body: JSON.stringify(input),
  })
export const inspectionEvidenceUrl = (orderId, evidenceId) =>
  `/api/inspection-evidence/${encodeURIComponent(orderId)}/${encodeURIComponent(evidenceId)}`
export const getMarketComparisons = (vehicle, options = {}) =>
  apiRequest("/market-comparisons", {
    ...options,
    method: "POST",
    body: JSON.stringify(vehicle),
  })
const listingCheckSignal = (signal) => {
  const deadline = AbortSignal.timeout(55000)
  return signal ? AbortSignal.any([signal, deadline]) : deadline
}
export const createListing = (listing) =>
  apiRequest("/listings", {
    method: "POST",
    body: JSON.stringify(listing),
    signal: listingCheckSignal(),
  })
export const checkListingPhotos = (listing, options = {}) =>
  apiRequest("/listings/photo-check", {
    ...options,
    method: "POST",
    body: JSON.stringify(listing),
    signal: listingCheckSignal(options.signal),
  })
export const updateListing = (id, patch) =>
  apiRequest(`/listings/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
    ...(patch.photos && { signal: listingCheckSignal() }),
  })
export const removeListing = (id) =>
  apiRequest(`/listings/${encodeURIComponent(id)}`, { method: "DELETE" })
export const resubmitListing = (id, input) =>
  apiRequest(`/listings/${encodeURIComponent(id)}/resubmit`, {
    method: "POST",
    body: JSON.stringify(input),
    signal: listingCheckSignal(),
  })
export const getListingReviews = (options) =>
  apiRequest("/admin/listing-reviews", options)
export const getAdminUsers = (options) => apiRequest("/admin/users", options)
export const updateAdminUserStatus = (id, input) =>
  apiRequest(`/admin/users/${encodeURIComponent(id)}/status`, {
    method: "POST",
    body: JSON.stringify(input),
  })
export const reviewListing = (id, input) =>
  apiRequest(`/admin/listing-reviews/${encodeURIComponent(id)}`, {
    method: "POST",
    body: JSON.stringify(input),
  })
export function uploadPhotos(files) {
  const body = new FormData()
  for (const file of files) body.append("photos", file)
  return apiRequest("/uploads/photos", {
    method: "POST",
    body,
    signal: AbortSignal.timeout(60000),
  })
}

export const submitBid = (id, amount) =>
  apiRequest(`/auctions/${encodeURIComponent(id)}/bids`, {
    method: "POST",
    body: JSON.stringify({ amount }),
  })
export const purchaseNow = (id, expectedPrice) =>
  apiRequest(`/auctions/${encodeURIComponent(id)}/buy-now`, {
    method: "POST",
    body: JSON.stringify({ expectedPrice }),
  })
export const auctionDemoAction = (id, action, fields = {}) =>
  apiRequest(`/auctions/${encodeURIComponent(id)}/demo`, {
    method: "POST",
    body: JSON.stringify({ action, ...fields }),
  })
export const resetDemoBuyer = (buyer = "you") =>
  apiRequest(`/demo/accounts/${encodeURIComponent(buyer)}/reset`, {
    method: "POST",
    body: "{}",
  })

export const signIn = (input) =>
  apiRequest("/auth/login", { method: "POST", body: JSON.stringify(input) })
export const signUp = (input) =>
  apiRequest("/auth/register", { method: "POST", body: JSON.stringify(input) })
export const signOut = () =>
  apiRequest("/auth/logout", { method: "POST", body: "{}" })
export const openConversation = (carId) =>
  apiRequest("/conversations", {
    method: "POST",
    body: JSON.stringify({ carId }),
  })
export const postMessage = (id, text, clientMessageId) =>
  apiRequest(`/conversations/${encodeURIComponent(id)}/messages`, {
    method: "POST",
    body: JSON.stringify({ text, clientMessageId }),
  })
export const readConversation = (id, through) =>
  apiRequest(`/conversations/${encodeURIComponent(id)}/read`, {
    method: "POST",
    body: JSON.stringify({ through }),
  })
export const submitMessageReport = (id, mid, reason) =>
  apiRequest(
    `/conversations/${encodeURIComponent(id)}/messages/${encodeURIComponent(mid)}/report`,
    { method: "POST", body: JSON.stringify({ reason }) },
  )
export const saveFavourite = (id, saved) =>
  apiRequest(`/favourites/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify({ saved }),
  })
export const readNotifications = (id, audience) =>
  apiRequest(`/notifications/${encodeURIComponent(id)}/read`, {
    method: "POST",
    body: JSON.stringify({ audience }),
  })
export const getMessageReports = (options) =>
  apiRequest("/admin/message-reports", options)
export const reviewMessageReport = (id, status) =>
  apiRequest(`/admin/message-reports/${encodeURIComponent(id)}`, {
    method: "POST",
    body: JSON.stringify({ status }),
  })
export const changePassword = (input) =>
  apiRequest("/auth/password", { method: "POST", body: JSON.stringify(input) })
export const getContactOptions = (options) =>
  apiRequest("/auth/contact-options", options)
export const requestEmailVerification = () => postAuth("/email/request")
export const verifyEmail = (token) => postAuth("/email/verify", { token })
export const requestPasswordReset = (email) =>
  postAuth("/password/request", { email })
export const resetPassword = (input) => postAuth("/password/reset", input)
export const requestPhoneCode = (number) =>
  postAuth("/phone/request", { number })
export const verifyPhoneCode = (input) => postAuth("/phone/verify", input)

function postAuth(route, input) {
  return apiRequest(`/auth${route}`, {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export const getSellerApplication = (options) =>
  apiRequest("/seller-applications/me", options)
export const getSellerApplications = (options) =>
  apiRequest("/seller-applications", options)
export const submitSellerApplication = (input) =>
  apiRequest("/seller-applications", {
    method: "POST",
    body: JSON.stringify(input),
  })
export const reviewSellerApplication = (id, input) =>
  apiRequest(`/seller-applications/${encodeURIComponent(id)}/review`, {
    method: "POST",
    body: JSON.stringify(input),
  })
