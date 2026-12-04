export const MIN_PASSWORD_LENGTH = 8
export const MAX_PASSWORD_LENGTH = 128
export const PASSWORD_LENGTH_MESSAGE = `Use a password between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`

export function isPasswordLengthValid(password) {
  return (
    typeof password === "string" &&
    password.length <= MAX_PASSWORD_LENGTH &&
    [...password].length >= MIN_PASSWORD_LENGTH
  )
}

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
