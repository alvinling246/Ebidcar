import assert from "node:assert/strict"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter, Routes, Route } from "react-router"
import { initialAuction } from "../shared/auctions.js"
import { sampleListings } from "../shared/sampleListings.js"
import { mkdir, writeFile, rm } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { randomUUID } from "node:crypto"
import { build } from "vite"
import react from "@vitejs/plugin-react"
import { mkRooms } from "../src/data/demoState.js"
import { marketReferences } from "../server/data/marketReferences.js"
import {
  compareReferences,
  validateReferenceRecords,
  REFERENCE_MAX_AGE,
} from "../server/services/marketComparisons.js"

test(
  "gallery and empty marketplace rendering",
  { timeout: 30000 },
  async (t) => {
    // Compile actual JSX once into a server-renderable bundle. No browser, Vite
    // module-runner transport, watcher, or listening dev server is involved.
    const root = fileURLToPath(new URL("../", import.meta.url))
    const base = path.join(root, ".cache", "render-tests")
    const directory = path.join(base, randomUUID())
    await mkdir(directory, { recursive: true })
    t.after(async () => {
      assert.equal(path.dirname(path.resolve(directory)), path.resolve(base))
      await rm(directory, { recursive: true, force: true })
    })
    const entry = path.join(directory, "entry.jsx")
    await writeFile(
      entry,
      [
        "export { PhotoPicker } from '../../../src/components/PhotoPicker.jsx';",
        "export { InspectionAppointment } from '../../../src/components/InspectionAppointment.jsx';",
        "export { default as Landing } from '../../../src/pages/Landing.jsx';",
        "export { AppContext } from '../../../src/context/AppContext.js';",
        "export { BuyNowButton, DepositPanel, CarCard } from '../../../src/components/ui.jsx';",
        "export { Layout } from '../../../src/app/Layout.jsx';",
        "export { BuyNowSettings } from '../../../src/components/BuyNowSettings.jsx';",
        "export { default as Auction } from '../../../src/pages/Auction.jsx';",
        "export { MarketComparisonResults, MarketPriceComparison, MarketComparisonOverview } from '../../../src/components/MarketPriceComparison.jsx';",
        "export { default as Detail } from '../../../src/pages/Detail.jsx';",
        "export { ManageAuction, CreateListing, ListingDraftCard } from '../../../src/pages/Seller.jsx';",
        "export { default as Browse } from '../../../src/pages/Browse.jsx';",
        "export { default as Auth } from '../../../src/pages/Auth.jsx';",
        "export { default as Account } from '../../../src/pages/Account.jsx';",
        "export { ForgotPassword, ResetPassword, VerifyEmail } from '../../../src/pages/AccountRecovery.jsx';",
        "export { default as Messages } from '../../../src/pages/Messages.jsx';",
        "export { Notifications } from '../../../src/pages/Buyer.jsx';",
        "export { LanguageProvider } from '../../../src/i18n/LanguageProvider.jsx';",
        "export { LanguageSelector } from '../../../src/components/LanguageSelector.jsx';",
        "export { RequireAccount } from '../../../src/components/RequireAccount.jsx';",
        "export { AccountSecurity } from '../../../src/components/AccountSecurity.jsx';",
        "export { BuyerOffer } from '../../../src/components/BuyerOffer.jsx';",
        "export { Profile } from '../../../src/pages/Buyer.jsx';",
        "export { PriceEstimate } from '../../../src/components/PriceEstimate.jsx';",
        "export { SellerApplicationForm, ApplicationStatus, SellerApplicationQueue } from '../../../src/pages/SellerApplication.jsx';",
        "export { ListingReviewQueue } from '../../../src/pages/AdminListingReviews.jsx';",
        "export { AdminDashboard, AdminAuctions } from '../../../src/pages/Admin.jsx';",
        "export { SellerPendingListing, ListingReviewStatus } from '../../../src/components/ListingReviewStatus.jsx';",
      ].join("\n"),
    )
    const result = await build({
      configFile: false,
      plugins: [react()],
      logLevel: "silent",
      build: {
        ssr: entry,
        outDir: directory,
        emptyOutDir: false,
        minify: false,
      },
    })
    const output = result.output.find(
      (item) => item.type === "chunk" && item.isEntry,
    )
    const {
      PhotoPicker,
      InspectionAppointment,
      Landing,
      AppContext,
      BuyNowButton,
      BuyNowSettings,
      DepositPanel,
      Auction,
      MarketComparisonResults,
      MarketPriceComparison,
      MarketComparisonOverview,
      Detail,
      ManageAuction,
      CreateListing,
      ListingDraftCard,
      Browse,
      Auth,
      Account,
      ForgotPassword,
      ResetPassword,
      VerifyEmail,
      Messages,
      Notifications,
      LanguageProvider,
      LanguageSelector,
      Layout,
      RequireAccount,
      AccountSecurity,
      BuyerOffer,
      Profile,
      PriceEstimate,
      CarCard,
      SellerApplicationForm,
      ApplicationStatus,
      SellerApplicationQueue,
      ListingReviewQueue,
      AdminDashboard,
      AdminAuctions,
      SellerPendingListing,
      ListingReviewStatus,
    } = await import(pathToFileURL(path.join(directory, output.fileName)).href)

    const now = Date.now()
    const car = {
      ...sampleListings[0],
      id: "test-car",
      buyNowEnabled: true,
      buyNowPrice: 49000,
      reserve: 44000,
      endsAt: now + 86400000,
    }
    const room = initialAuction(car, { now })
    const context = {
      role: "buyer",
      rooms: { [car.id]: room },
      now,
      ME: "you",
      mine: [],
      cars: [car],
      myBids: {},
      orders: {},
      restricted: false,
    }
    const render = (component, value = context, route, language = "en") =>
      renderToStaticMarkup(
        React.createElement(
          LanguageProvider,
          { initialLanguage: language },
          React.createElement(
            MemoryRouter,
            { initialEntries: [route ?? "/"] },
            React.createElement(
              AppContext.Provider,
              { value },
              route
                ? React.createElement(
                    Routes,
                    null,
                    React.createElement(Route, {
                      path: route.startsWith("/auction/")
                        ? "/auction/:id"
                        : route.startsWith("/messages/")
                          ? "/messages/:tid"
                          : "*",
                      element: component,
                    }),
                  )
                : component,
            ),
          ),
        ),
      )

    await t.test(
      "admin reporting renders saved prices, counts and the CSV download",
      () => {
        const value = {
          ...context,
          role: "admin",
          adminReport: {
            totals: { users: 26, activeAuctions: 1, bidsToday: 4 },
            days: [{ date: "2026-11-23", bids: 4, users: 2 }],
            auctions: [
              {
                ...car,
                askingPrice: 48000,
                bidPrice: 40100,
                bidCount: 4,
                status: "live",
              },
            ],
            queues: {
              moderation: 1,
              sellerApplications: 2,
              messageReports: 3,
              inspectionDisputes: 0,
            },
          },
        }
        const overview = render(React.createElement(AdminDashboard), value)
        assert.match(overview, /Bids today<\/p>/)
        assert.match(overview, />4<\/p>/)
        const auctions = render(React.createElement(AdminAuctions), value)
        assert.match(
          auctions,
          /href="\/api\/admin\/reports\/auctions.csv" download=""/,
        )
        assert.match(auctions, /RM[\s\u00a0]*48,000/)
        assert.match(auctions, /RM[\s\u00a0]*40,100/)
        assert.match(auctions, /href="\/admin\/inspection-disputes"/)
        assert.match(
          render(React.createElement(AdminAuctions), value, null, "ms"),
          /Eksport laporan \(CSV\)/,
        )
      },
    )

    await t.test(
      "login and recovery forms render with translated labels and keep the token out of form fields",
      () => {
        const token = "a".repeat(43)
        const login = render(React.createElement(Auth), context, "/auth", "ms")
        assert.match(login, /href="\/forgot-password"[^>]*>Lupa kata laluan\?/)
        const register = render(
          React.createElement(Auth),
          context,
          "/auth?mode=register",
          "ms",
        )
        assert.match(register, /minLength="8"/i)
        assert.match(
          register,
          /Gunakan kata laluan antara 8 hingga 128 aksara\./,
        )
        const forgot = render(
          React.createElement(ForgotPassword),
          context,
          "/forgot-password",
          "zh-Hans",
        )
        assert.match(forgot, /发送重置链接/)
        const reset = render(
          React.createElement(ResetPassword),
          context,
          `/reset-password?token=${token}`,
          "ms",
        )
        assert.match(reset, /Simpan kata laluan baharu/)
        assert.match(reset, /autoComplete="new-password"/i)
        assert.match(reset, /minLength="8"/i)
        assert.ok(!reset.includes(token))
        const verify = render(
          React.createElement(VerifyEmail),
          context,
          `/verify-email?token=${token}`,
        )
        assert.match(verify, /href="\/auth\?from=%2Fverify-email%3Ftoken%3D/)
        assert.ok(verify.includes(token))
      },
    )

    await t.test(
      "inspection rescheduling keeps the confirmed appointment visible and lets only the recipient accept",
      () => {
        const order = {
          status: "paid",
          step: 4,
          inspection: {
            acceptedAt: null,
            deadlineAt: now + 24 * 3600000,
            appointment: {
              version: 3,
              confirmed: {
                startsAt: now + 3600000,
                location: "Existing workshop",
              },
              proposal: {
                startsAt: now + 7200000,
                location: "Proposed workshop",
                proposedBy: "seller",
              },
            },
          },
        }
        const appointment = (as, data = order, language = "en") =>
          render(
            React.createElement(InspectionAppointment, { order: data, as }),
            context,
            undefined,
            language,
          )
        const buyer = appointment("buyer")
        assert.match(buyer, /Existing workshop/)
        assert.match(buyer, /Proposed workshop/)
        assert.match(buyer, /MYT/)
        assert.match(buyer, /Accept appointment/)
        assert.doesNotMatch(appointment("seller"), /Accept appointment/)
        assert.match(appointment("buyer", order, "ms"), /Terima janji temu/)
        assert.match(appointment("buyer", order, "zh-Hans"), /接受预约/)
        const paused = appointment("buyer", {
          ...order,
          dispute: { status: "open" },
        })
        assert.doesNotMatch(
          paused,
          /Accept appointment|Suggest a different slot/,
        )
      },
    )

    await t.test(
      "pending listings have review actions and no countdown or buyer actions in all languages",
      () => {
        const pending = {
          ...car,
          status: "pending_review",
          endsAt: null,
          priceEstimate: null,
          condition: "Good",
          moderation: {
            status: "pending",
            revision: 1,
            submittedAt: now,
            history: [],
            photoCheck: {
              status: "possible_mismatch",
              findings: [
                {
                  photoIndex: 0,
                  field: "vehicle",
                  observed: "Proton Saga",
                  evidence: "vision",
                },
              ],
            },
          },
        }
        const value = {
          ...context,
          role: "seller",
          mine: [car.id],
          rooms: { [car.id]: initialAuction(pending) },
        }
        for (const language of ["en", "zh-Hans", "ms"]) {
          const html = render(
            React.createElement(SellerPendingListing, { car: pending }),
            value,
            undefined,
            language,
          )
          assert.ok(html.includes(`/seller/edit/${car.id}`))
          assert.ok(!html.includes("Highest bid"))
          const queue = render(
            React.createElement(ListingReviewQueue, {
              listings: [pending],
              history: [],
              busy: null,
              onReview: () => {},
            }),
            context,
            undefined,
            language,
          )
          assert.ok(queue.includes("<textarea"))
          assert.match(queue, /type="checkbox"/)
          assert.ok(queue.includes("Proton Saga"))
          assert.ok(
            queue.includes(
              {
                en: "Possible photo mismatch",
                "zh-Hans": "照片可能与车辆资料不符",
                ms: "Foto mungkin tidak sepadan dengan butiran kereta",
              }[language],
            ),
          )
          if (language === "en")
            assert.match(
              queue,
              /<button\b[^>]*disabled=""[^>]*>Approve and start auction<\/button>/,
            )
          assert.ok(
            queue.includes('maxLength="1000"') ||
              queue.includes('maxlength="1000"'),
          )
          if (language !== "en") {
            assert.ok(!html.includes("Revise and resubmit"))
            assert.ok(!queue.includes("Approve and start auction"))
          }
          const rejected = render(
            React.createElement(ListingReviewStatus, {
              car: {
                ...pending,
                status: "rejected",
                moderation: {
                  ...pending.moderation,
                  status: "rejected",
                  reason: "Browse cars",
                },
              },
            }),
            value,
            undefined,
            language,
          )
          assert.ok(
            rejected.includes("Browse cars"),
            "Admin-authored reasons stay as written",
          )
          const browse = render(
            React.createElement(Browse),
            { ...value, cars: [pending], soldIds: [] },
            undefined,
            language,
          )
          assert.ok(!browse.includes(`/car/${car.id}`))
        }
      },
    )
    await t.test(
      "moderation paginates the queue and history independently",
      () => {
        const history = Array.from({ length: 23 }, (_, index) => ({
          id: `decision-${index + 1}`,
          listingId: car.id,
          revision: index + 1,
          vehicle: `Review vehicle ${index + 1}`,
          decision: "approved",
          reviewedAt: now + index,
          reviewedBy: { name: "Moderator" },
        }))
        const reviewQueue = (decisions, listings = []) =>
          render(
            React.createElement(ListingReviewQueue, {
              listings,
              history: decisions,
              busy: null,
              onReview: () => {},
            }),
            { ...context, role: "admin" },
          )
        const renderedDecisions = (html) =>
          Array.from(html.matchAll(/Review vehicle (\d+)</g), ([, number]) =>
            Number(number),
          )

        const fullHistory = reviewQueue(history)
        assert.deepEqual(
          renderedDecisions(fullHistory),
          [23, 22, 21, 20, 19, 18, 17, 16, 15, 14],
        )
        assert.match(
          fullHistory,
          /<\/ul><nav\b[^>]*aria-label="Review history pages"/,
        )
        assert.match(
          fullHistory,
          /<button\b[^>]*\bdisabled=""[^>]*>Previous page<\/button>/,
        )
        assert.match(fullHistory, /<button\b[^>]*>Next page<\/button>/)
        assert.deepEqual(
          Array.from(
            fullHistory.matchAll(
              /<button\b[^>]*aria-label="Go to page (\d+)"[^>]*>/g,
            ),
            ([button, page]) => [
              Number(page),
              button.includes('aria-current="page"'),
            ],
          ),
          [
            [1, true],
            [2, false],
            [3, false],
          ],
        )

        const singlePage = reviewQueue(history.slice(0, 10))
        assert.equal(renderedDecisions(singlePage).length, 10)
        assert.doesNotMatch(singlePage, /aria-label="Review history pages"/)

        const pendingListings = Array.from({ length: 12 }, (_, index) => ({
          ...car,
          id: `pending-${index + 1}`,
          status: "pending_review",
          moderation: { status: "pending", revision: 1, submittedAt: now },
        }))
        const bothSections = reviewQueue(history, pendingListings)
        assert.equal((bothSections.match(/<textarea\b/g) ?? []).length, 10)
        assert.match(
          bothSections,
          /<nav\b[^>]*aria-label="Review queue pages"[^>]*class="[^"]*\bjustify-center\b/,
        )
        assert.deepEqual(
          renderedDecisions(bothSections),
          renderedDecisions(fullHistory),
        )
      },
    )
    await t.test(
      "messages preserve raw user text in both languages and show archived history",
      () => {
        const id = `${car.id}:you`
        const thread = {
          id,
          carId: car.id,
          car,
          buyer: "you",
          sellerId: "owner",
          unread: { buyer: 1, seller: 0 },
          msgs: [
            {
              id: "system",
              from: "system",
              text: "Conversation started",
              at: now,
              sequence: 0,
            },
            {
              id: "user",
              from: "seller",
              text: "Browse cars",
              at: now,
              sequence: 1,
            },
          ],
        }
        const value = {
          ...context,
          threads: { [id]: thread },
          unreadFor: () => 1,
          contactUnlocked: () => false,
        }
        for (const language of ["zh-Hans", "ms"]) {
          const html = render(
            React.createElement(Messages),
            value,
            `/messages/${id}`,
            language,
          )
          assert.equal((html.match(/Browse cars/g) ?? []).length, 2) // Preview and bubble must not translate authored text.
          assert.ok(html.includes('role="log"'))
          assert.ok(!html.includes("Write a message"))
          const archived = render(
            React.createElement(Messages),
            { ...value, cars: [], rooms: {}, role: "seller", ME: "owner" },
            `/messages/${id}`,
            language,
          )
          assert.ok(archived.includes("Browse cars"))
          assert.ok(!archived.includes("<input"))
        }
      },
    )
    await t.test(
      "saved notifications render their action links and translated messages",
      () => {
        for (const language of ["zh-Hans", "ms"]) {
          const html = render(
            React.createElement(Notifications),
            {
              ...context,
              notifs: [
                {
                  id: "alert",
                  type: "message",
                  audience: "buyer",
                  text: "New message about Perodua Myvi",
                  to: "/messages/test",
                  at: now,
                  read: false,
                },
              ],
            },
            undefined,
            language,
          )
          assert.ok(!html.includes("New message about"))
          assert.ok(html.includes("Perodua Myvi"))
        }
      },
    )
    await t.test(
      "top bar language choices and buyer/seller navigation render in Chinese and Malay",
      () => {
        for (const [language, buyerNav, sellerNav, settings] of [
          ["zh-Hans", "我的出价", "发布车源", "账户设置"],
          ["ms", "Bidaan saya", "Cipta iklan", "Tetapan akaun"],
        ]) {
          const selector = render(
            React.createElement(LanguageSelector),
            context,
            undefined,
            language,
          )
          for (const name of ["English", "中文", "Bahasa Melayu"])
            assert.ok(selector.includes(name))
          const selected = [...selector.matchAll(/<option\b[^>]*>/g)].find(
            ([tag]) => tag.includes(`value="${language}"`),
          )?.[0]
          assert.ok(selected?.includes('selected=""'))
          for (const [role, label] of [
            ["buyer", buyerNav],
            ["seller", sellerNav],
          ]) {
            const html = render(
              React.createElement(Layout),
              { ...context, role, notifs: [], unreadFor: () => 0 },
              "/account",
              language,
            )
            assert.ok(html.includes(label), `${role}: ${language}`)
            assert.ok(html.indexOf("<select") < html.indexOf("</header>"))
            assert.ok(html.includes(`aria-label="${settings}"`))
            assert.match(html, /aria-current="page"[^>]*href="\/account"/)
          }
        }
      },
    )

    await t.test(
      "admin navigation uses a single toolbar with a localized disclosure for all destinations",
      () => {
        const admin = {
          ...context,
          role: "admin",
          notifs: [],
        }
        for (const [language, more, menu] of [
          ["en", "More", "Admin menu"],
          ["zh-Hans", "更多", "管理员菜单"],
          ["ms", "Lagi", "Menu pentadbir"],
        ]) {
          const route = "/admin/message-reports"
          const html = render(
            React.createElement(Layout),
            admin,
            route,
            language,
          )
          const header = html.slice(
            html.indexOf("<header"),
            html.indexOf("</header>"),
          )
          const menus = [...header.matchAll(/<nav\b[^>]*>([\s\S]*?)<\/nav>/g)]
          assert.equal(menus.length, 1)
          const [, navigation] = menus[0]
          assert.doesNotMatch(navigation, /overflow-x|flex-wrap/)
          assert.ok(navigation.includes(`>${more}</span>`))
          assert.ok(navigation.includes(`>${menu}</span>`))
          const id = navigation.match(
            /aria-expanded="false" aria-controls="([^"]+)"/,
          )?.[1]
          assert.ok(id)
          const dropdown = navigation.match(/<ul\b[^>]*>([\s\S]*?)<\/ul>/)
          assert.ok(dropdown[0].startsWith(`<ul id="${id}" hidden=""`))
          const [, links] = dropdown
          assert.equal([...links.matchAll(/<a\b/g)].length, 8)
          assert.equal([...links.matchAll(/<li class="xl:hidden">/g)].length, 5)
          assert.match(
            links,
            /aria-current="page"[^>]*href="\/admin\/message-reports"/,
          )
          assert.match(links, /href="\/account"/)
        }
      },
    )

    await t.test(
      "translated buyer filters and seller forms retain canonical dropdown and input values",
      () => {
        const value = {
          ...context,
          favs: [],
          compare: [],
          soldIds: [],
          sellerVerified: true,
        }
        for (const [language, heading, automatic, create] of [
          ["zh-Hans", "浏览进行中的拍卖", "自动挡", "发布车源"],
          ["ms", "Lihat lelongan langsung", "Automatik", "Cipta iklan"],
        ]) {
          const browse = render(
            React.createElement(Browse),
            value,
            undefined,
            language,
          )
          assert.ok(browse.includes(heading))
          assert.ok(
            browse.includes(`<option value="Auto">${automatic}</option>`),
          )
          const seller = render(
            React.createElement(CreateListing),
            { ...value, role: "seller" },
            undefined,
            language,
          )
          assert.ok(seller.includes(create))
          assert.ok(seller.includes('value="1.5 AV"'))
          assert.ok(seller.includes('value="2021"'))
          assert.ok(seller.includes('value="Perodua"'))
          for (const make of ["Nissan", "Mazda", "Mitsubishi", "Hyundai"])
            assert.ok(seller.includes(`value="${make}"`))
        }
        const auth = render(
          React.createElement(Auth),
          value,
          undefined,
          "zh-Hans",
        )
        assert.ok(auth.includes("登录"))
      },
    )

    await t.test(
      "account forms and permission gates render without demo credentials or identities",
      () => {
        const auth = render(React.createElement(Auth), context)
        assert.match(auth, /autocomplete="current-password"/i)
        assert.ok(auth.includes('name="email"'))
        assert.ok(!auth.includes("password123"))
        assert.ok(!auth.includes("aiman.hakim"))
        assert.ok(!auth.includes("Moderate platform"))
        const registration = render(
          React.createElement(Auth),
          context,
          "/auth?mode=register",
          "zh-Hans",
        )
        assert.ok(registration.includes("登录后可申请卖家资料"))
        assert.ok(!registration.includes('name="role"'))
        assert.ok(!registration.includes('value="admin"'))
        assert.match(registration, /minlength="8"/i)
        const content = React.createElement("span", null, "PRIVATE CONTENT")
        const gate = React.createElement(
          RequireAccount,
          { roles: ["seller"] },
          content,
        )
        const denied = render(
          gate,
          { ...context, role: "buyer" },
          "/seller",
          "ms",
        )
        assert.ok(!denied.includes("PRIVATE CONTENT"))
        assert.ok(
          render(gate, {
            ...context,
            role: "buyer",
            user: { role: "buyer", sellerApproved: true, id: "approved" },
          }).includes("PRIVATE CONTENT"),
        )
        assert.ok(
          render(gate, { ...context, role: "seller" }).includes(
            "PRIVATE CONTENT",
          ),
        )
        assert.ok(
          !render(gate, { ...context, authLoading: true, role: null }).includes(
            "PRIVATE CONTENT",
          ),
        )
        const security = render(
          React.createElement(AccountSecurity),
          context,
          undefined,
          "zh-Hans",
        )
        assert.ok(security.includes("账户安全"))
        assert.ok(security.includes('name="currentPassword"'))
        const buyer = {
          ...context,
          user: { name: "Actual Buyer", email: "actual@example.test" },
          favs: [],
          mine: [],
          logout: () => {},
        }
        const profile = render(React.createElement(Profile), buyer)
        assert.ok(profile.includes("My bids"))
        assert.ok(profile.includes("Bidding history"))
        assert.ok(!profile.includes('name="currentPassword"'))
        assert.ok(!profile.includes("Contact verification"))
        assert.ok(!profile.includes("Aiman Hakim"))
        assert.ok(!profile.includes("2019 Perodua Bezza"))
        const account = render(React.createElement(Account), buyer)
        assert.ok(account.includes("Account settings"))
        assert.ok(account.includes("Actual Buyer"))
        assert.ok(account.includes("actual@example.test"))
        assert.ok(account.includes('name="currentPassword"'))
        assert.ok(account.includes("Contact verification"))
        const own = {
          ...context,
          offers: {
            [car.id]: { to: context.ME, status: "sent", amount: 45000 },
          },
        }
        assert.ok(
          render(
            React.createElement(BuyerOffer, { car }),
            own,
            undefined,
            "zh-Hans",
          ).includes("接受报价"),
        )
        assert.equal(
          render(React.createElement(BuyerOffer, { car }), {
            ...own,
            ME: "another-buyer",
          }),
          "",
        )
      },
    )

    await t.test(
      "registration navigation and seller application screens retain normal-account permissions",
      () => {
        const guest = {
          ...context,
          role: null,
          user: null,
          notifs: [],
          unreadFor: () => 0,
        }
        const header = render(React.createElement(Layout), guest, "/auth")
        const registerLink = header.match(
          /<a[^>]*href="(?:#)?\/auth\?mode=register"[^>]*>/,
        )?.[0]
        assert.ok(registerLink)
        assert.ok(!registerLink.includes("hidden"))
        for (const route of [
          "/auth?mode=register",
          "/auth?mode=register&role=seller",
        ]) {
          const html = render(React.createElement(Auth), context, route)
          assert.ok(html.includes('name="name"'))
          assert.match(html, /autocomplete="new-password"/i)
          assert.ok(!html.includes('name="role"'))
          assert.ok(html.includes("Apply for a seller profile after login."))
        }
        const login = render(React.createElement(Auth), context, "/auth")
        assert.ok(!login.includes('name="name"'))
        assert.match(login, /autocomplete="current-password"/i)
        const approved = {
          ...context,
          user: { id: "approved", role: "buyer", sellerApproved: true },
          notifs: [],
          unreadFor: () => 0,
        }
        const approvedHeader = render(React.createElement(Layout), approved)
        assert.ok(
          approvedHeader.includes('href="/seller"') ||
            approvedHeader.includes('href="#/seller"'),
        )
        assert.ok(!approvedHeader.includes('href="/seller/apply"'))
        const draft = {
          id: "app-1",
          name: "Good",
          type: "dealer",
          city: "Shah Alam",
          phone: "+60129876543",
          description: "Good",
          submittedAt: Date.now(),
          status: "pending",
          applicant: { name: "Actual User", email: "actual@example.test" },
        }
        const form = render(
          React.createElement(SellerApplicationForm, {
            user: { name: "Actual User" },
            application: draft,
          }),
          context,
          undefined,
          "zh-Hans",
        )
        assert.ok(form.includes("卖家资料"))
        assert.ok(
          form.includes(
            '<option value="dealer" selected="">汽车经销商</option>',
          ),
        )
        assert.ok(form.includes('value="Good"'))
        assert.ok(form.includes('name="confirmed"'))
        assert.ok(!form.includes('name="status"'))
        const pending = render(
          React.createElement(ApplicationStatus, { application: draft }),
          context,
          undefined,
          "ms",
        )
        assert.ok(pending.includes("Anda boleh terus membeli dan membida"))
        const rejected = render(
          React.createElement(ApplicationStatus, {
            application: {
              ...draft,
              status: "rejected",
              reason: "Good",
              reviewedAt: Date.now(),
            },
          }),
          context,
          undefined,
          "zh-Hans",
        )
        assert.ok(
          rejected.includes("重新提交申请") || rejected.includes("重新提交"),
        )
        assert.ok(rejected.includes(">Good</p>"))
        const queue = render(
          React.createElement(SellerApplicationQueue, {
            applications: [draft],
          }),
          context,
          undefined,
          "zh-Hans",
        )
        assert.ok(queue.includes("批准卖家资料"))
        assert.ok(queue.includes("拒绝申请"))
        assert.ok(queue.includes("actual@example.test"))
        assert.ok(
          render(React.createElement(BuyNowButton, { car }), {
            ...context,
            role: "seller",
            mine: [],
          }).includes("Buy now"),
        )
      },
    )

    await t.test(
      "saved listing drafts have a resumable dashboard card in all languages",
      () => {
        const draft = {
          form: {
            brand: "Honda",
            model: "City",
            year: "2016",
            variant: "1.5 V",
          },
          step: 3,
          updatedAt: Date.now(),
        }
        for (const [language, label] of [
          ["en", "Continue draft"],
          ["zh-Hans", "继续编辑草稿"],
          ["ms", "Sambung draf"],
        ]) {
          const html = render(
            React.createElement(ListingDraftCard, { draft }),
            context,
            undefined,
            language,
          )
          assert.ok(html.includes(label))
          assert.ok(html.includes('href="/seller/new"'))
          assert.ok(html.includes("2016 Honda City 1.5 V"))
        }
        assert.equal(
          render(React.createElement(ListingDraftCard, { draft: null })),
          "",
        )
      },
    )

    await t.test(
      "translated detail and auction pages preserve vehicle identities and seller-authored notes",
      () => {
        const original = { ...car, notes: "Good" }
        const value = {
          ...context,
          cars: [original],
          favs: [],
          compare: [],
          sellerVerified: true,
        }
        const before = JSON.stringify(value)
        for (const [language, ai, comparison, history] of [
          [
            "zh-Hans",
            "示例或旧有价格范围",
            "比较其他网站的价格",
            "实时出价记录",
          ],
          [
            "ms",
            "Julat harga contoh atau terdahulu",
            "Bandingkan harga laman web lain",
            "Sejarah bidaan langsung",
          ],
        ]) {
          const details = render(
            React.createElement(Detail),
            value,
            `/auction/${car.id}`,
            language,
          )
          assert.ok(details.includes(ai))
          assert.ok(details.includes(comparison))
          assert.ok(details.includes("Perodua"))
          assert.ok(details.includes("Myvi"))
          assert.ok(
            details.includes(">Good</p>"),
            "Seller notes remain untranslated",
          )
          const auction = render(
            React.createElement(Auction),
            value,
            `/auction/${car.id}`,
            language,
          )
          assert.ok(auction.includes(history))
        }
        assert.equal(JSON.stringify(value), before)
      },
    )

    await t.test(
      "trained point and refused estimates render across buyer screens without invented ranges",
      () => {
        const estimate = {
          status: "experimental",
          source: "historical_listing_experiment",
          estimatedPrice: 43100,
          currency: "MYR",
          model: "catboost",
          datasetLastUpdated: "2024-05-06",
          reasons: [],
        }
        const current = {
          ...car,
          aiLow: null,
          aiHigh: null,
          engineLitres: 1.5,
          state: "Selangor",
          priceEstimate: estimate,
        }
        const value = {
          ...context,
          cars: [current],
          favs: [],
          compare: [],
          soldIds: [],
          offers: {},
          threads: {},
        }
        for (const [language, label, engine] of [
          ["zh-Hans", "实验性AI估价", "发动机排量"],
          ["ms", "Anggaran AI eksperimen", "Kapasiti enjin"],
        ]) {
          const details = render(
            React.createElement(Detail),
            value,
            `/auction/${car.id}`,
            language,
          )
          assert.ok(details.includes(label))
          assert.ok(details.includes(engine))
          assert.ok(details.includes("RM 43,100"))
          assert.ok(details.includes("CatBoost"))
          assert.ok(
            details.indexOf(label) <
              details.indexOf(
                language === "zh-Hans"
                  ? "比较其他网站的价格"
                  : "Bandingkan harga laman web lain",
              ),
          )
          const sellerForm = render(
            React.createElement(CreateListing),
            value,
            undefined,
            language,
          )
          assert.ok(sellerForm.includes(engine))
          assert.ok(sellerForm.includes('value="Selangor"'))
          assert.ok(sellerForm.includes('step="0.1"'))
          for (const Component of [Auction, Landing]) {
            const html = render(
              React.createElement(Component),
              value,
              Component === Auction ? `/auction/${car.id}` : undefined,
              language,
            )
            assert.ok(html.includes("RM 43,100"))
            assert.ok(!html.includes("NaN"))
          }
        }
        const refused = {
          ...current,
          priceEstimate: {
            source: estimate.source,
            status: "insufficient_data",
            estimatedPrice: null,
            reasons: [
              "This vehicle model has no development-training records.",
            ],
          },
        }
        const noEstimate = { ...value, cars: [refused] }
        for (const Component of [Detail, Auction, Landing]) {
          const html = render(
            React.createElement(Component),
            noEstimate,
            Component === Landing ? undefined : `/auction/${car.id}`,
          )
          assert.ok(html.includes("Insufficient data"))
          assert.ok(!html.includes("NaN"))
          assert.ok(!html.includes("RM 43,100"))
          assert.ok(!html.includes("Fair price"))
        }
        const card = render(
          React.createElement(CarCard, { car: refused }),
          noEstimate,
        )
        assert.ok(!card.includes("NaN"))
        const stale = { ...refused, aiLow: 1, aiHigh: 999999 }
        const panel = render(React.createElement(PriceEstimate, { car: stale }))
        assert.ok(panel.includes("Insufficient data"))
        assert.ok(!panel.includes("999,999"))
      },
    )

    await t.test(
      "price references and deposit screens translate without changing source prices or order state",
      () => {
        const recorded = Date.parse("2026-11-18T06:00:00.000Z")
        const data = compareReferences(
          validateReferenceRecords(marketReferences, recorded),
          car,
          recorded,
        )
        const order = {
          carId: car.id,
          buyer: "you",
          kind: "buynow",
          status: "pending",
          amount: 49000,
          deposit: 2500,
          dueAt: recorded + 86400000,
        }
        for (const [language, pending, reserved] of [
          ["zh-Hans", "记录时待成交", "已预订—等待订金"],
          [
            "ms",
            "Jualan menunggu semasa direkodkan",
            "Ditempah — menunggu deposit",
          ],
        ]) {
          const html = render(
            React.createElement(MarketComparisonOverview, {
              data,
              vehicle: car,
              prices: [{ id: "bid", label: "Current bid", amount: 42000 }],
            }),
            context,
            undefined,
            language,
          )
          assert.ok(html.includes(pending))
          assert.ok(html.includes("RM 39,800"))
          assert.ok(html.includes("Carlist.my"))
          if (language === "zh-Hans") assert.ok(html.includes("2026年11月18日"))
          const deposit = render(
            React.createElement(DepositPanel, { car, order }),
            context,
            undefined,
            language,
          )
          assert.ok(deposit.includes(reserved))
          assert.ok(deposit.includes("RM 2,500"))
        }
        assert.equal(order.status, "pending")
        assert.equal(order.amount, 49000)
      },
    )

    await t.test(
      "market comparisons show dated prices, source links, fees and the selected Ebidcar price gap",
      () => {
        const recorded = Date.parse("2026-11-18T06:00:00.000Z")
        const data = compareReferences(
          validateReferenceRecords(marketReferences, recorded),
          car,
          recorded,
        )
        const html = renderToStaticMarkup(
          React.createElement(MarketComparisonResults, {
            data,
            prices: [{ id: "ask", label: "Your asking price", amount: 48500 }],
          }),
        )
        for (const text of [
          "Mudah.my",
          "Carlist.my",
          "Carro",
          "RM 36,700",
          "RM 38,800",
          "RM 39,800",
          "Median RM 37,750",
          "RM 10,750",
          "28.5%",
          "Pending sale when recorded",
          "18 Nov 2026",
          "processing fee",
        ])
          assert.ok(html.includes(text), text)
        assert.ok(html.includes('target="_blank"'))
        assert.ok(html.includes('rel="noopener noreferrer"'))
        assert.ok(html.includes(marketReferences[0].url))
        const overview = renderToStaticMarkup(
          React.createElement(MarketComparisonOverview, {
            data,
            vehicle: car,
            prices: [
              { id: "bid", label: "Current bid (may rise)", amount: 42000 },
            ],
          }),
        )
        for (const text of [
          "Ebidcar",
          "Mudah.my",
          "Carlist.my",
          "Carro",
          "RM 42,000",
          "RM 36,700",
          "RM 38,800",
          "RM 39,800",
          "Pending sale when recorded",
          "18 Nov 2026",
        ])
          assert.ok(overview.includes(text), text)
      },
    )

    await t.test(
      "missing and stale market references cannot produce a fake comparable price",
      () => {
        const recorded = Date.parse("2026-11-18T06:00:00.000Z")
        const records = validateReferenceRecords(marketReferences, recorded)
        const empty = compareReferences(
          records,
          { ...car, model: "Bezza" },
          recorded,
        )
        let html = renderToStaticMarkup(
          React.createElement(MarketComparisonResults, { data: empty }),
        )
        assert.ok(html.includes("No directly comparable recent references"))
        assert.ok(html.includes("Search Mudah.my"))
        assert.ok(!html.includes("Median RM"))
        const stale = compareReferences(
          records,
          car,
          recorded + REFERENCE_MAX_AGE,
        )
        html = renderToStaticMarkup(
          React.createElement(MarketComparisonResults, { data: stale }),
        )
        assert.ok(html.includes("Over 30 days old"))
        assert.ok(!html.includes("Median RM"))
      },
    )

    await t.test(
      "buyer and seller pages include the comparison panel and explain dated references",
      () => {
        const value = {
          ...context,
          favs: [],
          compare: [],
          soldIds: [],
          threads: {},
          offers: {},
        }
        for (const Component of [Detail, ManageAuction, Auction]) {
          const html = render(
            React.createElement(Component),
            Component === ManageAuction ? { ...value, mine: [car.id] } : value,
            `/auction/${car.id}`,
          )
          assert.ok(html.includes("Compare other website prices"))
          assert.ok(html.includes("Dated references"))
          assert.ok(html.includes("not a live feed"))
          if (Component !== ManageAuction) {
            const sidebarStart = html.indexOf(
              '<aside aria-label="Vehicle prices and market comparison"',
            )
            const sidebar = html.slice(
              sidebarStart,
              html.indexOf("</aside>", sidebarStart),
            )
            assert.ok(sidebarStart >= 0, "Buyer pricing has its own sidebar")
            assert.ok(
              sidebar.includes("Compare other website prices"),
              "Comparison is in the pricing sidebar",
            )
            assert.ok(sidebar.includes("Checking price references…"))
            assert.ok(sidebar.includes("motion-safe:animate-pulse"))
            if (Component === Auction) {
              const comparisonStart = sidebar.indexOf(
                "Compare other website prices",
              )
              for (const control of ["+ RM 100", "+ RM 500", "Custom bid"]) {
                const controlStart = sidebar.indexOf(`>${control}</button>`)
                assert.ok(
                  controlStart >= 0 && controlStart < comparisonStart,
                  `${control} appears before the comparison panel`,
                )
              }
            }
            for (const source of ["Ebidcar", "Mudah.my", "Carlist.my", "Carro"])
              assert.ok(
                sidebar.indexOf(source) < sidebar.indexOf("<details"),
                `${source} is visible outside the expandable details`,
              )
          }
        }
        const invalid = renderToStaticMarkup(
          React.createElement(MarketPriceComparison, {
            vehicle: { brand: "Perodua", model: "Myvi", year: 0 },
          }),
        )
        assert.ok(invalid.includes("Enter a valid car model"))
      },
    )

    await t.test(
      "buyer price comparisons use the asking price across auction states",
      () => {
        const listing = { ...car, price: 47300, startBid: 40000 }
        const opening = initialAuction(listing, { now })
        const bidding = {
          ...opening,
          bids: [
            ...opening.bids,
            {
              id: "customer-bid",
              who: "other-buyer",
              amount: 40100,
              at: now,
              kind: "bid",
            },
          ],
          bidCount: 1,
          genuineBidCount: 1,
          highBidder: "other-buyer",
        }
        for (const [name, currentRoom, orders] of [
          ["Buy Now available", opening, {}],
          ["customer bid", bidding, {}],
          [
            "purchase reserved",
            { ...bidding, status: "reserved", ended: true },
            {
              [listing.id]: {
                status: "pending",
                buyer: "other-buyer",
                amount: 46700,
              },
            },
          ],
        ]) {
          for (const Component of [Detail, Auction]) {
            const html = render(
              React.createElement(Component),
              {
                ...context,
                cars: [listing],
                rooms: { [listing.id]: currentRoom },
                orders,
                favs: [],
                compare: [],
                soldIds: [],
                threads: {},
                offers: {},
              },
              `/auction/${listing.id}`,
            )
            const start = html.indexOf("Compare other website prices")
            const end = html.indexOf("<details", start)
            const state = `${Component.name}, ${name}`
            assert.ok(start >= 0 && end > start, state)
            const overview = html.slice(start, end)
            assert.match(overview, /\bRM 47,300\b/, state)
            assert.match(overview, /Ebidcar asking price/, state)
            assert.doesNotMatch(
              overview,
              /\bRM (40,000|40,100|46,700|49,000)\b/,
              state,
            )
          }
        }
      },
    )

    await t.test(
      "Buy Now is visible only for eligible customer auctions",
      () => {
        assert.ok(
          render(React.createElement(BuyNowButton, { car })).includes(
            "Buy now",
          ),
        )
        for (const value of [
          { ...context, role: "seller", mine: [car.id] },
          { ...context, rooms: { [car.id]: { ...room, genuineBidCount: 1 } } },
          {
            ...context,
            rooms: { [car.id]: { ...room, ended: true, status: "reserved" } },
          },
        ])
          assert.equal(
            render(React.createElement(BuyNowButton, { car }), value),
            "",
          )
        assert.equal(
          render(
            React.createElement(BuyNowButton, {
              car: { ...car, buyNowEnabled: false },
            }),
          ),
          "",
        )
      },
    )

    await t.test(
      "seller opt-in and locked auction terms render correctly",
      () => {
        const props = {
          enabled: false,
          price: "",
          onEnabledChange() {},
          onPriceChange() {},
        }
        assert.ok(
          !renderToStaticMarkup(
            React.createElement(BuyNowSettings, props),
          ).includes('type="number"'),
        )
        const html = renderToStaticMarkup(
          React.createElement(BuyNowSettings, {
            ...props,
            enabled: true,
            price: "49000",
            locked: true,
          }),
        )
        assert.ok(html.includes('value="49000"'))
        assert.ok(html.includes('disabled=""'))
        assert.ok(html.includes("terms are locked"))
      },
    )

    await t.test(
      "opening prices are not customer bids and unmet reserve does not claim a winner",
      () => {
        let html = render(
          React.createElement(Auction),
          context,
          `/auction/${car.id}`,
        )
        assert.ok(html.includes("No customer bids yet"))
        assert.ok(html.includes("Starting price"))
        assert.ok(!html.includes("HIGHEST"))
        html = render(
          React.createElement(Auction),
          {
            ...context,
            rooms: {
              [car.id]: { ...room, ended: true, result: "reserve_not_met" },
            },
          },
          `/auction/${car.id}`,
        )
        assert.ok(html.includes("reserve price was not met"))
        assert.ok(!html.includes("You won this auction"))
      },
    )

    await t.test(
      "Buy Now displays a pending reservation before payment",
      () => {
        const html = render(
          React.createElement(DepositPanel, {
            car,
            order: {
              carId: car.id,
              buyer: "you",
              kind: "buynow",
              status: "pending",
              amount: 49000,
              deposit: 2500,
              dueAt: now + 86400000,
            },
          }),
        )
        assert.ok(html.includes("Reserved — deposit pending"))
        assert.ok(html.includes("Buy Now price"))
        assert.ok(!html.includes("Purchase confirmed"))
      },
    )

    await t.test(
      "Stripe sandbox returns show pending confirmation and use the hosted payment option",
      () => {
        const html = render(
          React.createElement(DepositPanel, {
            car,
            order: {
              carId: car.id,
              buyer: "you",
              kind: "won",
              status: "pending",
              amount: 49000,
              deposit: 2500,
              dueAt: now + 86400000,
            },
          }),
          { ...context, paymentProvider: "stripe-sandbox" },
          `/auction/${car.id}?checkout=complete`,
        )
        assert.match(html, /Waiting for Stripe Sandbox to confirm your deposit/)
        assert.match(html, /Pay Deposit/)
        assert.doesNotMatch(html, /Demo: last 8 seconds|Deposit paid/)
      },
    )

    await t.test(
      "uploaded images render with cover and reorder controls",
      () => {
        const url = "/uploads/photos/00000000-0000-4000-8000-000000000001.webp"
        const html = renderToStaticMarkup(
          React.createElement(PhotoPicker, {
            photos: [url, "d"],
            onChange: () => {},
          }),
        )
        assert.ok(html.includes(`src="${url}"`))
        assert.ok(html.includes(">Cover</span>"))
        assert.ok(html.includes("Make photo 2 the cover"))
        assert.ok(html.includes("Remove photo 1"))
        assert.ok(html.includes("2 of 8 photos selected"))
      },
    )

    await t.test(
      "an empty or fully ended marketplace does not assume a featured car",
      () => {
        for (const data of [
          { cars: [], rooms: {} },
          {
            cars: [{ id: "sold-demo" }],
            rooms: { "sold-demo": { ended: true, endsAt: 0 } },
          },
        ]) {
          const html = renderToStaticMarkup(
            React.createElement(
              MemoryRouter,
              null,
              React.createElement(
                AppContext.Provider,
                { value: data },
                React.createElement(Landing),
              ),
            ),
          )
          assert.ok(html.includes("No live auctions yet"))
          assert.ok(html.includes("0 auctions live right now"))
        }
        assert.deepEqual(mkRooms([]), {})
      },
    )
  },
)
