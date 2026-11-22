import { getPriceEstimate } from "../../shared/priceEstimates.js"
const u = (id, w = 900, h = 640) =>
  `https://images.unsplash.com/photo-${id}?w=${w}&h=${h}&fit=crop&auto=format`
export const IMG = {
  a: "1605270396307-d00ba5cda1d0",
  b: "1605270397189-b613ace3b4f3",
  c: "1599491143816-8c1ea12a4e06",
  d: "1692305610636-f5157dbe6008",
  e: "1737928434290-b9b7867240e2",
  f: "1609831489866-3a2fe235f093",
  i1: "1625690180114-5530b1304127",
  i2: "1533630217389-3a5e4dff5683",
}
export const img = (reference, w, h) => {
  if (Object.hasOwn(IMG, reference)) return u(IMG[reference], w, h)
  if (typeof reference === "string" && reference.startsWith("/uploads/photos/"))
    return reference
  return "/images/car-placeholder.svg"
}
export const sellers = {
  s1: {
    name: "Aiman Auto Hub",
    verified: true,
    since: 2021,
    sold: 48,
    rating: 4.8,
    city: "Shah Alam, Selangor",
  },
  s2: {
    name: "Lim Kah Wai",
    verified: true,
    since: 2023,
    sold: 6,
    rating: 4.9,
    city: "George Town, Penang",
  },
  s3: {
    name: "KL Prime Motors",
    verified: true,
    since: 2020,
    sold: 112,
    rating: 4.7,
    city: "Cheras, KL",
  },
  s4: {
    name: "Farah Zainal",
    verified: false,
    since: 2026,
    sold: 0,
    rating: 0,
    city: "Petaling Jaya, Selangor",
  },
}
export { sampleListings as cars } from "../../shared/sampleListings.js"
export const LISTING_FEE = 0
export const PREMIUM_FEE = 49
export const txFee = (amount) =>
  Math.min(250, Math.max(50, Math.round((amount * 0.005) / 10) * 10))
export const condition = (c) =>
  c.condition ??
  (c.owners <= 1 && c.mileage < 40000
    ? "Excellent"
    : c.mileage < 75000
      ? "Good"
      : "Fair")
export const pastSales = [
  { car: "2020 Perodua Aruz 1.5 AV", amount: 61500, date: "02 Nov 2026" },
  {
    car: "2019 Proton Persona 1.6 Premium",
    amount: 33800,
    date: "18 Oct 2026",
  },
  { car: "2021 Toyota Yaris 1.5 G", amount: 62900, date: "29 Sep 2026" },
]
export const rm = (n) => "RM " + n.toLocaleString("en-MY")
export const km = (n) => n.toLocaleString("en-MY") + " km"
export const verdict = (car) => getPriceEstimate(car).kind
export const bidders = [
  "azlan.m",
  "siti_n88",
  "kevin.tan",
  "rajesh_k",
  "nurul.h",
  "wei.jie",
  "hafiz.r",
  "priya.s",
]
export const sellerListings = [
  { id: "myvi-2021", status: "Live", bids: 23, views: 1204 },
  { id: "axia-2023", status: "Live", bids: 9, views: 560 },
  { id: "saga-2018", status: "Live", bids: 14, views: 802 },
  { id: "civic-2021", status: "Draft", bids: 0, views: 0 },
  { id: "vios-2019", status: "Sold", bids: 27, views: 1890 },
]
export const modQueue = [
  {
    id: "m1",
    car: "2022 Proton X70 Premium",
    seller: "FastCash Motors",
    flag: "Price 38% below AI estimate · duplicate photos",
    risk: "High",
    img: "a",
  },
  {
    id: "m2",
    car: "2019 Toyota Vios 1.5 G",
    seller: "Farah Zainal",
    flag: "Grant document unreadable",
    risk: "Medium",
    img: "c",
  },
  {
    id: "m3",
    car: "2020 Honda City 1.5 S",
    seller: "KL Prime Motors",
    flag: "Mileage mismatch with service records",
    risk: "Low",
    img: "f",
  },
]
export const docQueue = [
  {
    id: "d1",
    who: "Farah Zainal",
    doc: "Vehicle grant (geran)",
    car: "Toyota Vios 2019",
    when: "2h ago",
  },
  {
    id: "d2",
    who: "Lim Kah Wai",
    doc: "Road tax 2026",
    car: "Honda City 2020",
    when: "5h ago",
  },
  {
    id: "d3",
    who: "FastCash Motors",
    doc: "Business registration (SSM)",
    car: "—",
    when: "1d ago",
  },
]
export const bidsPerDay = [
  { d: "Mon", bids: 412, users: 38 },
  { d: "Tue", bids: 489, users: 52 },
  { d: "Wed", bids: 530, users: 44 },
  { d: "Thu", bids: 478, users: 61 },
  { d: "Fri", bids: 702, users: 75 },
  { d: "Sat", bids: 884, users: 93 },
  { d: "Sun", bids: 765, users: 80 },
]

export const getSeller = (car) =>
  car.sellerProfile ??
  sellers[car.seller] ?? {
    name: "Seller",
    verified: false,
    since: new Date().getFullYear(),
    sold: 0,
    rating: 0,
    city: car.location,
  }
