import { Link } from "react-router"
import { Download, Gavel, ShieldAlert, TrendingUp, Users } from "lucide-react"
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { useApp } from "../hooks/useApp.js"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { PaginatedList } from "../components/PaginatedList.jsx"
import {
  Card,
  Countdown,
  Page,
  Stat,
  Title,
  btn,
  cx,
} from "../components/ui.jsx"
import { img } from "../data/demo.js"
import { auctionReportUrl } from "../services/api.js"

const auctionStatuses = {
  live: "Live",
  ended: "Ended",
  reserve_not_met: "Reserve not met",
  reserved: "Reserved",
  sold: "Sold",
}
const reviewQueues = [
  ["moderation", "Moderation", "/admin/moderation"],
  ["sellerApplications", "Seller applications", "/admin/seller-applications"],
  ["messageReports", "Message reports", "/admin/message-reports"],
  ["inspectionDisputes", "Inspection disputes", "/admin/inspection-disputes"],
]

function ReportStatus() {
  const { adminReport, listingsError, refreshAccount } = useApp()
  const { t } = useI18n()
  if (listingsError)
    return (
      <Card className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-sm">
          {t(
            adminReport
              ? "Showing the last saved report view. Refresh failed."
              : "Could not load the admin report.",
          )}
        </p>
        <button
          type="button"
          className={cx(btn.ghost, btn.sm)}
          onClick={() => void refreshAccount().catch(() => {})}
        >
          {t("Retry")}
        </button>
      </Card>
    )
  if (adminReport) return null
  return (
    <p className="text-sm text-slate2" role="status">
      {t("Loading admin report…")}
    </p>
  )
}

function DailyChart({ title, days, measure, color }) {
  const { t, locale } = useI18n()
  const formatter = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kuala_Lumpur",
  })
  const chartData = days.map((day) => ({
    ...day,
    label: formatter.format(new Date(day.date + "T00:00:00+08:00")),
  }))
  return (
    <Card>
      <h2 className="font-bold">{t(title)}</h2>
      <div className="mt-4 h-64">
        <ResponsiveContainer>
          <BarChart data={chartData} aria-label={t(title)}>
            <CartesianGrid stroke="#e3e8f1" vertical={false} />
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 12, fill: "#5a6785" }}
            />
            <YAxis
              allowDecimals={false}
              domain={[0, "dataMax + 1"]}
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 12, fill: "#5a6785" }}
              width={44}
            />
            <Tooltip cursor={{ fill: "#eef3fc" }} />
            <Bar
              dataKey={measure}
              name={t(measure === "bids" ? "Customer bids" : "New accounts")}
              fill={color}
              radius={[6, 6, 0, 0]}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
}

export function AdminDashboard() {
  const { adminReport } = useApp()
  const { locale } = useI18n()
  const formatCount = (value) => value.toLocaleString(locale)
  return (
    <Page wide>
      <Title title="Platform overview" sub="Last 7 days · Malaysia time" />
      <ReportStatus />
      {adminReport && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat
              label="Total users"
              value={formatCount(adminReport.totals.users)}
              icon={<Users size={18} />}
            />
            <Stat
              label="Active auctions"
              value={formatCount(adminReport.totals.activeAuctions)}
              icon={<Gavel size={18} />}
              tone="hot"
            />
            <Stat
              label="Bids today"
              value={formatCount(adminReport.totals.bidsToday)}
              icon={<TrendingUp size={18} />}
              tone="fair"
            />
            <Stat
              label="Pending review"
              value={formatCount(adminReport.queues.moderation)}
              icon={<ShieldAlert size={18} />}
              tone="hot"
            />
          </div>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <DailyChart
              title="Customer bids per day"
              measure="bids"
              color="#123a8f"
              days={adminReport.days}
            />
            <DailyChart
              title="New accounts per day"
              measure="users"
              color="#12935a"
              days={adminReport.days}
            />
          </div>
        </>
      )}
    </Page>
  )
}

export function AdminAuctions() {
  const { adminReport } = useApp()
  const { t, locale } = useI18n()
  const formatPrice = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "MYR",
    maximumFractionDigits: 0,
  })
  return (
    <Page wide>
      <Title
        title="Auction monitoring & reports"
        sub="Published auctions and open review queues."
        right={
          adminReport && (
            <a href={auctionReportUrl} download className={btn.ghost}>
              <Download size={16} aria-hidden="true" />
              {t("Export report (CSV)")}
            </a>
          )
        }
      />
      <ReportStatus />
      {adminReport && (
        <>
          {adminReport.auctions.length === 0 ? (
            <Card>{t("No published auctions yet.")}</Card>
          ) : (
            <PaginatedList
              items={adminReport.auctions}
              label={t("Published auctions pages")}
            >
              {(pageAuctions) => (
                <div className="overflow-x-auto rounded-2xl border border-line bg-white">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <caption className="sr-only">
                      {t("Published auctions")}
                    </caption>
                    <thead className="bg-canvas text-xs uppercase text-slate2">
                      <tr>
                        <th scope="col" className="p-4">
                          {t("Car")}
                        </th>
                        <th scope="col" className="p-4">
                          {t("Asking price")}
                        </th>
                        <th scope="col" className="p-4">
                          {t("Highest customer bid / opening price")}
                        </th>
                        <th scope="col" className="p-4">
                          {t("Customer bids")}
                        </th>
                        <th scope="col" className="p-4">
                          {t("Auction status")}
                        </th>
                        <th scope="col" className="p-4">
                          {t("Time left")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageAuctions.map((auction) => (
                        <tr key={auction.id} className="border-t border-line">
                          <th scope="row" className="p-4 font-semibold">
                            <div className="flex items-center gap-3">
                              {auction.coverPhoto && (
                                <img
                                  src={img(auction.coverPhoto, 120, 90)}
                                  alt=""
                                  loading="lazy"
                                  className="h-10 w-14 shrink-0 rounded-lg object-cover"
                                />
                              )}
                              <div>
                                {auction.year} {auction.brand} {auction.model}
                                {auction.variant && (
                                  <span className="block text-xs font-normal text-slate2">
                                    {auction.variant}
                                  </span>
                                )}
                              </div>
                            </div>
                          </th>
                          <td className="p-4 tabular-nums">
                            {formatPrice.format(auction.askingPrice)}
                          </td>
                          <td className="p-4 font-bold tabular-nums">
                            {formatPrice.format(auction.bidPrice)}
                          </td>
                          <td className="p-4 tabular-nums">
                            {auction.bidCount.toLocaleString(locale)}
                          </td>
                          <td className="p-4">
                            {t(auctionStatuses[auction.status] ?? "Ended")}
                          </td>
                          <td className="p-4">
                            {auction.status === "live" &&
                            auction.endsAt != null ? (
                              <Countdown endsAt={auction.endsAt} />
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </PaginatedList>
          )}
          <h2 className="mb-3 mt-8 text-lg font-bold">{t("Review queues")}</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {reviewQueues.map(([key, label, to]) => (
              <Link
                key={key}
                to={to}
                className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white p-5 font-semibold hover:border-navy focus-visible:outline-2 focus-visible:outline-navy"
              >
                {t(label)}
                <span className="rounded-full bg-navy-50 px-3 py-1 text-sm tabular-nums text-navy">
                  {adminReport.queues[key].toLocaleString(locale)}
                </span>
              </Link>
            ))}
          </div>
        </>
      )}
    </Page>
  )
}
