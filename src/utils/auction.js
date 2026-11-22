export {
  DEPOSIT_WINDOW,
  GRACE,
  RESTRICTION,
  depositFor,
} from "../../shared/auctions.js"
export const maskName = (n, me) =>
  n === me ? "You" : n.length <= 3 ? n : n.slice(0, 2) + "***" + n.slice(-1)
