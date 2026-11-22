import AdminListingReviews from "./AdminListingReviews.jsx"
import { useAdminAccounts } from "./AdminUsers.jsx"
import { Link } from "react-router"
import { Users, Gavel, TrendingUp, ShieldAlert, Download } from "lucide-react"
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { useApp } from "../hooks/useApp.js"
import {
  Card,
  Countdown,
  Page,
  Stat,
  Title,
  btn,
  cx,
} from "../components/ui.jsx"
import { bidsPerDay, img, rm } from "../data/demo.js"
export { default as AdminUsers } from "./AdminUsers.jsx"

export function AdminDashboard() {
  const { cars, soldIds } = useApp()
  const { data } = useAdminAccounts()
  const pending = cars.filter((car) => car.status === "pending_review").length
  const live = cars.filter(
    (c) => c.status === "live" && !soldIds.includes(c.id),
  ).length
  const tip = { borderRadius: 12, border: "1px solid #e3e8f1", fontSize: 13 }
  return (
    <Page wide>
      <Title title="Platform overview" sub="Last 7 days · Malaysia" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Total users"
          value={data ? data.users.length.toLocaleString() : "—"}
          icon={<Users size={18} />}
        />
        <Stat
          label="Active auctions"
          value={live}
          sub="Published live auctions"
          icon={<Gavel size={18} />}
          tone="hot"
        />
        <Stat
          label="Bids today"
          value="765"
          sub="+12% vs yesterday"
          icon={<TrendingUp size={18} />}
          tone="fair"
        />
        <Stat
          label="Pending review"
          value={pending}
          sub="Listings awaiting a decision"
          icon={<ShieldAlert size={18} />}
          tone="hot"
        />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="font-bold">Bids per day</h2>
          <div className="mt-4 h-72">
            <ResponsiveContainer>
              <AreaChart data={bidsPerDay}>
                <defs>
                  <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#123a8f" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#123a8f" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#e3e8f1" vertical={false} />
                <XAxis
                  dataKey="d"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 12, fill: "#5a6785" }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 12, fill: "#5a6785" }}
                  width={36}
                />
                <Tooltip contentStyle={tip} />
                <Area
                  dataKey="bids"
                  stroke="#123a8f"
                  strokeWidth={2.5}
                  fill="url(#g)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <h2 className="font-bold">New users per day</h2>
          <div className="mt-4 h-72">
            <ResponsiveContainer>
              <BarChart data={bidsPerDay}>
                <CartesianGrid stroke="#e3e8f1" vertical={false} />
                <XAxis
                  dataKey="d"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 12, fill: "#5a6785" }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 12, fill: "#5a6785" }}
                  width={36}
                />
                <Tooltip contentStyle={tip} cursor={{ fill: "#eef3fc" }} />
                <Bar dataKey="users" fill="#12935a" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
      <Card className="mt-6 flex flex-wrap items-center justify-between gap-4 !border-hot/30 !bg-hot-50">
        <div>
          <p className="font-bold text-hot">
            {pending} listings need moderation
          </p>
          <p className="text-sm text-ink/70">
            Review submitted car details, photos and prices before publishing.
          </p>
        </div>
        <Link to="/admin/moderation" className={btn.primary}>
          Open moderation queue
        </Link>
      </Card>
    </Page>
  )
}
export function AdminModeration() {
  return <AdminListingReviews />
}
export function AdminAuctions() {
  const { cars, rooms, soldIds, flash } = useApp()
  const reports = [
    [
      "Shill-bidding suspicion",
      "Proton X50 · bidders azlan.m / wei.jie",
      "Open",
    ],
    [
      "Seller unresponsive after sale",
      "Toyota Vios 2019 · Farah Zainal",
      "Investigating",
    ],
    ["Misleading mileage", "Honda City 2020 · KL Prime Motors", "Resolved"],
  ]
  return (
    <Page wide>
      <Title
        title="Auction monitoring & reports"
        sub="Real-time view of auctions across the platform."
        right={
          <button
            onClick={() => flash("Report exported (CSV)")}
            className={btn.ghost}
          >
            <Download size={16} />
            Export report
          </button>
        }
      />
      <div className="overflow-x-auto rounded-2xl border border-line bg-white">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-canvas text-xs uppercase text-slate2">
            <tr>
              <th className="p-4">Car</th>
              <th>Current bid</th>
              <th>Bids</th>
              <th>Time left</th>
              <th>Health</th>
            </tr>
          </thead>
          <tbody>
            {cars
              .filter(
                (car) => !["pending_review", "rejected"].includes(car.status),
              )
              .map((c) => {
                const r = rooms[c.id]
                const cur = r.bids.at(-1).amount
                const hot = c.bids > 35
                return (
                  <tr key={c.id} className="border-t border-line">
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <img
                          src={img(c.photos[0], 120, 90)}
                          className="h-10 w-14 rounded-lg object-cover"
                          alt=""
                        />
                        <span className="font-semibold">
                          {c.year} {c.brand} {c.model}
                        </span>
                      </div>
                    </td>
                    <td className="font-bold tabular-nums">{rm(cur)}</td>
                    <td>{c.bids}</td>
                    <td>
                      {soldIds.includes(c.id) || r.ended ? (
                        <span className="text-slate2">Closed</span>
                      ) : (
                        <Countdown endsAt={r.endsAt} />
                      )}
                    </td>
                    <td>
                      <span
                        className={cx(
                          "rounded-full px-2.5 py-1 text-xs font-bold",
                          hot ? "bg-hot-50 text-hot" : "bg-fair-50 text-fair",
                        )}
                      >
                        {hot ? "Heavy bidding" : "Normal"}
                      </span>
                    </td>
                  </tr>
                )
              })}
          </tbody>
        </table>
      </div>
      <h2 className="mb-3 mt-10 text-lg font-bold">User reports</h2>
      <div className="grid gap-3 md:grid-cols-3">
        {reports.map(([t, d, s]) => (
          <Card key={t} className="!p-5">
            <span
              className={cx(
                "rounded-full px-2.5 py-1 text-xs font-bold",
                s === "Open"
                  ? "bg-danger-50 text-danger"
                  : s === "Resolved"
                    ? "bg-fair-50 text-fair"
                    : "bg-hot-50 text-hot",
              )}
            >
              {s}
            </span>
            <p className="mt-3 font-bold">{t}</p>
            <p className="mt-1 text-sm text-slate2">{d}</p>
          </Card>
        ))}
      </div>
    </Page>
  )
}
