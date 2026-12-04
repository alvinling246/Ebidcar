import { initialAuction } from "../../shared/auctions.js"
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
