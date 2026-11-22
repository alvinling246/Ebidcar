import { initialAuction } from "../../shared/auctions.js"
let uid = 1000
export const nextDemoId = () => ++uid
export const mkRooms = (cars) => {
  const now = Date.now()
  const r = Object.fromEntries(
    cars.map((car) => [
      car.id,
      initialAuction(
        {
          ...car,
          reserve:
            car.reserve ??
            (Number.isFinite(car.aiLow) && car.aiLow > 0
              ? Math.round((car.aiLow * 0.97) / 100) * 100
              : car.startBid),
        },
        { sample: true, now },
      ),
    ]),
  )
  // The seeded sold listing has already ended with a buyer in the inspection stage.
  if (r["vios-2019"])
    r["vios-2019"] = {
      ...r["vios-2019"],
      ended: true,
      highBidder: "kevin.tan",
      endsAt: now - 86400000,
    }
  return r
}
export const seedOrders = () => {
  const t = Date.now()
  return {
    "vios-2019": {
      carId: "vios-2019",
      buyer: "kevin.tan",
      kind: "won",
      amount: 52400,
      deposit: 2600,
      createdAt: t - 2 * 86400000,
      dueAt: t - 86400000,
      status: "paid",
      paidAt: t - 1.6 * 86400000,
      step: 5,
      buyerConsent: false,
      sellerConsent: false,
    },
  }
}
export const seedThreads = () => {
  const t = Date.now()
  const m = (from, text, ago) => ({
    id: nextDemoId(),
    from,
    text,
    at: t - ago * 60000,
  })
  const th = (carId, buyer, msgs, ub, us) => ({
    id: `${carId}:${buyer}`,
    carId,
    buyer,
    msgs,
    unread: { buyer: ub, seller: us },
  })
  return Object.fromEntries(
    [
      th(
        "myvi-2021",
        "wei.jie",
        [
          m(
            "system",
            "Conversation started about the 2021 Perodua Myvi 1.5 AV",
            190,
          ),
          m(
            "buyer",
            "Hi, is the car still available? Can I view it this Saturday in Shah Alam?",
            185,
          ),
          m(
            "seller",
            "Yes it is available. Inspection can be arranged once the auction ends, Saturday mornings usually work.",
            160,
          ),
          m(
            "buyer",
            "Understood. Any scratches or dents I should know about?",
            42,
          ),
        ],
        0,
        1,
      ),
      th(
        "myvi-2021",
        "priya.s",
        [
          m(
            "system",
            "Conversation started about the 2021 Perodua Myvi 1.5 AV",
            600,
          ),
          m("buyer", "Would you accept an offer before the auction ends?", 590),
        ],
        0,
        1,
      ),
      th(
        "axia-2023",
        "kevin.tan",
        [
          m(
            "system",
            "Conversation started about the 2023 Perodua Axia 1.0 Advance",
            1500,
          ),
          m("buyer", "Is the service history complete?", 1490),
          m(
            "seller",
            "Yes, all services done at the authorised centre, records are available for viewing.",
            1400,
          ),
        ],
        0,
        0,
      ),
    ].map((x) => [x.id, x]),
  )
}
