// Account capabilities are independent of the buyer/seller workspace on screen.
export const canSell = (user) =>
  !!user &&
  (user.role === "seller" ||
    (user.role === "buyer" && user.sellerApproved === true))
export const canBuy = (user) =>
  !!user && ["buyer", "seller"].includes(user.role)
export const hasAccountRole = (user, role) =>
  role === "seller"
    ? canSell(user)
    : role === "buyer"
      ? canBuy(user)
      : user?.role === role
