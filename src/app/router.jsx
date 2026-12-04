import { protectedPage } from "../components/RequireAccount.jsx"
import Account from "../pages/Account.jsx"
import SellerApplication, {
  AdminSellerApplications,
} from "../pages/SellerApplication.jsx"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { createHashRouter, Link } from "react-router"
import { Page, btn, cx } from "../components/ui.jsx"
import { Layout } from "./Layout.jsx"
import Landing from "../pages/Landing.jsx"
import Auth from "../pages/Auth.jsx"
import {
  ForgotPassword,
  ResetPassword,
  VerifyEmail,
} from "../pages/AccountRecovery.jsx"
import Browse from "../pages/Browse.jsx"
import Detail from "../pages/Detail.jsx"
import Auction from "../pages/Auction.jsx"
import { Compare, Favourites, Notifications, Profile } from "../pages/Buyer.jsx"
import Messages from "../pages/Messages.jsx"
import AdminMessageReports from "../pages/AdminMessageReports.jsx"
import AdminInspectionDisputes from "../pages/AdminInspectionDisputes.jsx"
import AdminListingReviews from "../pages/AdminListingReviews.jsx"
import AdminUsers from "../pages/AdminUsers.jsx"
import Transaction from "../pages/Transaction.jsx"
import {
  SellerDashboard,
  CreateListing,
  EditListing,
  ManageAuction,
} from "../pages/Seller.jsx"
import { AdminDashboard, AdminAuctions } from "../pages/Admin.jsx"
const NotFound = () => {
  const { t: tr } = useI18n()
  return (
    <Page>
      <div className="rounded-2xl border border-line bg-white py-16 text-center">
        <p className="text-5xl font-extrabold text-navy">404</p>
        <h1 className="mt-3 text-2xl font-extrabold">{tr("Page not found")}</h1>
        <p className="mx-auto mt-2 max-w-md text-slate2">
          {tr(
            "This page does not exist or may have moved. Head back to the live auctions.",
          )}
        </p>
        <Link to="/browse" className={cx(btn.primary, "mt-6")}>
          {tr("Browse cars")}
        </Link>
      </div>
    </Page>
  )
}
export const router = createHashRouter([
  {
    path: "/",
    Component: Layout,
    ErrorBoundary: NotFound,
    children: [
      { index: true, Component: Landing },
      { path: "auth", Component: Auth },
      { path: "forgot-password", Component: ForgotPassword },
      { path: "reset-password", Component: ResetPassword },
      { path: "verify-email", Component: VerifyEmail },
      {
        path: "seller/apply",
        Component: protectedPage(SellerApplication, ["buyer"]),
      },
      {
        path: "admin/seller-applications",
        Component: protectedPage(AdminSellerApplications, ["admin"]),
      },
      {
        path: "account",
        Component: protectedPage(Account, ["buyer", "seller", "admin"]),
      },
      { path: "browse", Component: Browse },
      { path: "car/:id", Component: Detail },
      { path: "auction/:id", Component: Auction },
      { path: "compare", Component: Compare },
      {
        path: "favourites",
        Component: protectedPage(Favourites, ["buyer", "seller"]),
      },
      {
        path: "notifications",
        Component: protectedPage(Notifications, ["buyer", "seller"]),
      },
      {
        path: "profile",
        Component: protectedPage(Profile, ["buyer", "seller"]),
      },
      {
        path: "messages",
        Component: protectedPage(Messages, ["buyer", "seller"]),
      },
      {
        path: "messages/:tid",
        Component: protectedPage(Messages, ["buyer", "seller"]),
      },
      {
        path: "transaction/:id",
        Component: protectedPage(Transaction, ["buyer", "seller"]),
      },
      { path: "seller", Component: protectedPage(SellerDashboard, ["seller"]) },
      {
        path: "seller/edit/:id",
        Component: protectedPage(EditListing, ["seller"]),
      },
      {
        path: "seller/new",
        Component: protectedPage(CreateListing, ["seller"]),
      },
      {
        path: "seller/manage/:id",
        Component: protectedPage(ManageAuction, ["seller"]),
      },
      { path: "admin", Component: protectedPage(AdminDashboard, ["admin"]) },
      {
        path: "admin/message-reports",
        Component: protectedPage(AdminMessageReports, ["admin"]),
      },
      { path: "admin/users", Component: protectedPage(AdminUsers, ["admin"]) },
      {
        path: "admin/inspection-disputes",
        Component: protectedPage(AdminInspectionDisputes, ["admin"]),
      },
      {
        path: "admin/moderation",
        Component: protectedPage(AdminListingReviews, ["admin"]),
      },
      {
        path: "admin/auctions",
        Component: protectedPage(AdminAuctions, ["admin"]),
      },
      { path: "*", Component: NotFound },
    ],
  },
])
