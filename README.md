# Ebidcar

**Real-Time Bidding Car Marketplace Platform with AI Price Estimation** — final year project.

The Figma-exported interface has been converted to a standalone JavaScript project. React components use JSX, and the frontend and backend use ES module imports. The existing screen designs and prototype workflows are preserved.

## Technology

| Area | Configuration |
| --- | --- |
| Language | JavaScript (`.js` and `.jsx`) |
| Frontend | React 19, React Router, Vite |
| Styling | Tailwind CSS v4 |
| Backend | Node.js 22.12+ and Express 5 |
| Real-time transport | Socket.IO server and browser client foundation |
| Price estimation | Node.js API with local CatBoost inference and explicit formula/external providers |
| Demo data storage | Local JSON by default, optional MySQL snapshot and relational trials, and uploaded image files |
| Package manager | npm with `package-lock.json` |
| Tests | Node.js built-in test runner |

JSX is JavaScript syntax for React UI. TypeScript source files, type annotations, the TypeScript build configuration, and the direct TypeScript dependency have been removed. Dependencies may still distribute their own types.

## Run locally

Install Node.js 22.12 or newer, then run these commands from the project folder:

```sh
npm install
npm run dev
```

Open **http://localhost:8443**. The API runs at **http://127.0.0.1:3001**. The development command starts both processes and stops the other process if either exits. Existing Vite servers can be kept running with `npm run dev:server` in a separate terminal.

If PowerShell blocks `npm.ps1`, use `npm.cmd install` and `npm.cmd run dev`. Changing the system execution policy is unnecessary.

Configuration is optional. Copy `.env.example` to `.env` to change defaults (PowerShell: `Copy-Item .env.example .env`). Restart development processes after changing environment variables.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Frontend and API with automatic reload |
| `npm run dev:client` | Vite frontend only |
| `npm run dev:server` | Node.js API only |
| `npm run build` | Build frontend into `dist/` |
| `npm start` | Serve API, Socket.IO, and built frontend on port 3001 |
| `npm run preview` | Preview built frontend on port 8443; run API separately |
| `npm test` | Pricing, HTTP API, configuration, and Socket.IO tests |
| `npm run format` | Format application JavaScript and JSX |
| `npm run format:check` | Check application formatting |

To run the production build locally, use `npm run build`, then `npm start`, and open **http://127.0.0.1:3001**. Set `API_HOST=0.0.0.0` when the server must listen beyond the local computer. No hosting provider is required for local development.

## Structure

```text
src/
  app/          App composition and route definitions
  components/   Reusable UI and trust/transaction components
  context/      App context and browser prototype state
  data/         Seed cars, sellers, messages, and demo state
  hooks/        useApp and useCountdown
  pages/        Existing marketplace screens
  services/     HTTP API and Socket.IO client adapters
  utils/        Auction helpers and account-scoped listing drafts
  main.jsx      React entrypoint
  index.css     Global styles and Tailwind theme
server/
  config/       Validated runtime environment configuration
  middleware/   JSON error responses
  realtime/     Socket.IO auction subscriptions
  routes/       HTTP endpoint definitions
  services/     Price estimation and external model adapter
  utils/        HTTP error class
  app.js        Express application
  createServer.js HTTP and Socket.IO composition
  index.js      Server entrypoint
shared/         Vehicle choices shared by browser and API
tests/          JavaScript tests
```

Figma metadata and optional export scripts remain in `.figma/` for reference. Vite and the application no longer import or depend on them. The optional scripts now invoke npm.

## Price estimation

The default local ML provider connects the saved CatBoost experiment to `POST /api/price-estimates`. Sellers supply engine size in litres and a canonical Malaysian state alongside brand/model, year, mileage and transmission. Covered inputs receive an **experimental historical asking-price point estimate**; unsupported vehicles show **Insufficient data** with reasons. The model is not validated for current listings, completed sales or auction outcomes.

Try Honda City, 2016, 80,000 km, 1.5 litres, Auto, Selangor. The saved model and `.venv` are already present in this workspace. Use the normal `npm run dev` command; no extra model server or paid account is required. Setup on another computer, provider configuration and limitations are documented in [docs/price-estimation.md](docs/price-estimation.md).

Sellers enter their own asking price, starting bid and reserve. Estimates never fill or overwrite those prices. On publication the server recomputes and saves its own result; browser-supplied predictions are ignored. Unsupported predictions and temporary model failures still allow manually priced listings. Older saved sample ranges remain preserved and clearly labelled.

`PRICE_ESTIMATION_PROVIDER` defaults to `ml`. Explicit `baseline` and `api` providers remain available and labelled as formula/external ranges. External API keys stay server-side. Failed ML predictions never silently become formula values labelled as AI. The historical model supplies no validated prediction interval or auction bid recommendation.

## Accounts

Register a normal account through the top bar, then use **Become a seller** after login. Admins approve or reject applications in **Seller applications**. Approval adds selling access while keeping buying and bidding available; the server still prevents self-bids and self-purchases. Password login restores account permissions; sessions survive refresh/restart. Sellers manage their own listings and uploads, buyers act under their own IDs, and purchase details are visible only to participants and admins. Profile includes password changes with all-session revocation. Admin creation, local password recovery, and assigning legacy listings are documented in [docs/accounts.md](docs/accounts.md). Email and phone verification are not connected yet.

## API and real-time foundation

| Endpoint / event | Current behavior |
| --- | --- |
| `GET /api/health` | Returns API health JSON |
| `POST /api/price-estimates` | Validates vehicle input and returns a price estimate |
| `POST /api/market-comparisons` | Matches dated external asking-price references for a vehicle, before or after listing publication |
| `GET/POST /api/listings` | Read and create persistent local sample listings |
| `GET/PATCH/DELETE /api/listings/:id` | Read, edit, and delete sample listings |
| `GET/POST /api/admin/listing-reviews[/:id]` | Admin listing queue, revision-checked decisions and audit history |
| `POST /api/listings/:id/resubmit` | Owner submits corrected details for a new review |
| `POST /api/uploads/photos` | Validate and save up to 8 JPEG/PNG/WebP photos, 5 MB each |
| `GET /uploads/photos/:filename` | Serve a normalized uploaded image |
| `POST /api/auctions/:id/bids` | Validate and persist a customer bid atomically |
| `POST /api/auctions/:id/buy-now` | Reserve an eligible car at its stored fixed price |
| `POST /api/auctions/:id/demo` | Demo deposit, deadline, relisting, offer, and transaction actions |
| Socket.IO `platform:ready` | Identifies the service and `server-local-demo` bidding mode |
| Socket.IO `marketplace:changed` | Tells connected screens to reload the authoritative snapshot |
| Socket.IO `auction:subscribe` | Validates an auction ID and subscribes to one auction room per connection |
| Socket.IO `auction:bid` | Reserved for future per-room payloads; current screens use snapshot refreshes |

`GET /api/listings` returns public listings/rooms, account-scoped managed IDs, orders, offers and restrictions, a revision, and server time. Screens load this snapshot initially, on Socket.IO changes/reconnection, and every five seconds as a fallback. Older revisions cannot replace newer state. Bids and purchases use HTTP with explicit error handling; disconnected sockets do not queue purchase/bid requests for later replay. See the official [Socket.IO offline behavior documentation](https://socket.io/docs/v4/client-offline-behavior/) and [Express error handling documentation](https://expressjs.com/en/5x/guide/error-handling/).

## What remains prototype behavior

This conversion establishes the requested language and structure. It does not turn all original Figma interactions into production services:

- Buyer and seller accounts now use password authentication and server-side authorization with persistent cookie sessions. See [account setup and testing](docs/accounts.md).
- Listings, photos, bids, reservations, deposit status, restrictions, transaction progress, chat, favourites and notifications persist through the local API. Private activity is scoped to the signed-in account. Admins can review listings and message reports and suspend or reinstate registered accounts. The overview charts and auction reports use sample data. See [accounts](docs/accounts.md), [listing review](docs/listing-reviews.md), and [messaging and notifications](docs/messaging.md).
- Automatic competing bids and chat replies have been removed. Seed history is explicitly sample data and never creates a customer winner. Bids and messages require an authenticated participant; client-supplied identities cannot impersonate another account.
- Deposits, phone verification, document uploads, promotions, and transaction steps do not contact real providers.
- Uploaded photos are saved to disk and preserved on published listings. Existing seeded listings and the explicit sample-photo option use Unsplash placeholders.
- The trained price model is an experimental historical asking-price provider. The offline experiment remains reproducible. Demo transactions and archived orders persist in the configured repository.

Use the [relational migration guide](docs/mysql-migration.md) to rehearse importing a copy into a separate database. Real payment integration and evaluation against recent Malaysian prices are future stages.

## Buy Now and auction rules

Buy Now is optional and defaults to off, including existing listings. In **Create listing → Pricing**, enable **Offer Buy Now before the first customer bid** and enter a whole-RM price above the starting price and at least the reserve. Existing live listings can opt in through **Edit listing** before a customer bids. Asking price and Buy Now price are separate fields.

- The first genuine customer bid permanently closes Buy Now for that auction, even if the bid is below its fixed price. Opening prices are not bids. Historical seed bids are labelled sample history.
- The server checks current status, time, restrictions, price, and first-bid eligibility inside one serialized write. Concurrent bid/purchase requests or two buyers cannot both win. A changed price requires reviewing the new quote; a repeated successful purchase request from the same demo buyer keeps the original reservation/deadline.
- Buy Now creates **Reserved — deposit pending**, closes bidding, and starts a 24-hour deposit deadline. Demo payment keeps the car reserved and starts an inspection window. Both parties confirm handover to mark it sold.
- The server checks auction, payment, and inspection deadlines at startup and every five seconds while running. It saves results and alerts when browsers are closed and catches up on overdue events after a restart.
- At auction expiry, only a genuine customer bid meeting the reserve creates a purchase. Otherwise the auction closes without a winner. The deposit is due 24 hours after the scheduled auction end. If the server restarts after both deadlines, it records the expired purchase directly.
- A missed deposit expires the reservation and applies the existing demo restriction rule. The car stays closed until the seller explicitly relists it. Relisting starts a new auction. Existing demo technical-appeal and next-bidder offer controls remain available subject to server validation.
- Seller reserve/Buy Now terms lock after the first customer bid. Listings with customer bids or an active purchase cannot be deleted. Material changes to new review-managed listings require a new review and are locked once customer bids or an active purchase exist. Existing older listings retain their established editing rules.

Test with two fresh listings: buy one before bidding, then bid on the other and verify Buy Now disappears. Refresh or restart the API to verify bids/orders persist. Use **Demo: end auction now** to test reserve results and the deposit controls to simulate payment or expiry. Use separate browser profiles for distinct buyer/seller accounts. Older demo listings must be explicitly assigned using the local account command; see [accounts](docs/accounts.md).

### Inspection, cancellation and handover

New demo deposits start a 72-hour inspection window. The buyer can accept the inspection, cancel for a full demo refund, or report an undisclosed problem with up to three photos or PDF reports. If the window closes without a decision, the server records a full demo refund and makes the car eligible for relisting. The deadline and terms appear before payment.

In **Transaction progress**, either participant can propose a viewing time in Malaysia time and a meeting location. The other participant can accept or suggest a different slot. Both receive an in-app notification when a proposal is sent or accepted. An agreed appointment stays confirmed until both participants agree to a replacement. The appointment must be before the inspection deadline, and booking pauses during an open dispute.

An open dispute pauses the transaction and its inspection deadline. The buyer and admins can download the evidence. The seller can see the review status and decision. From **Admin → Inspection disputes**, an admin records a reason and either upholds the report with a full demo refund or dismisses it. Dismissal resumes the buyer's remaining inspection time. A buyer can submit one inspection dispute per reservation, before both parties complete handover.

Once the buyer accepts the inspection, both participants confirm handover separately. A completed sale requires both confirmations. A refund closes the reservation, alerts both parties in the app, and stays in **Demo refund history** after the seller relists the car. Previously paid reservations keep their existing payment terms and can use the new handover steps if still open. All deposits and refunds are simulated.

Schema version 1 is migrated automatically to version 2 on first access. The original JSON is kept as `data/local/marketplace.v1.backup.json`; existing listings and photos are retained and existing asking prices never silently enable Buy Now. Tests use isolated temporary data directories.

## Test listings and photos without MySQL

Run the existing `npm run dev` command and open http://localhost:8443. Use an approved seller account, choose **Create listing**, and upload photographs or select the sample-photo option. Each listing supports 1–8 photos. Choose a cover, reorder photos, and remove unwanted photos before publishing. The pricing step uses the configured provider (local ML by default); sellers enter their own prices.

Choose **Submit for review** after completing the form. New listings stay private until an admin approves them in **Moderation**, then their full selected auction duration begins. Rejections include a saved reason. Sellers can use **Revise and resubmit** to correct the same listing. Material edits before bidding return it to review; customer bids and active purchases lock these edits. Existing older listings retain their original editing controls. See [listing review and testing](docs/listing-reviews.md).

The server initializes eight sample listings on first use. Data is saved under `data/local/marketplace.json` and `data/local/photos/`, both excluded from Git. Set `LOCAL_DATA_DIRECTORY` to another folder to keep separate test datasets. No MySQL server or credentials are needed.

Photo uploads validate decoded image content and save normalized WebP files. Uploaded files are processed by the server before a listing is created. Cancelling an edit or removing a gallery reference does not automatically erase unused copies; the unused-photo endpoint provides explicit cleanup. See [the repository guide](server/repositories/README.md) for storage, endpoints, and limits.

## English, Chinese and Malay

Use the globe selector in the top bar to switch between **English**, **中文 (Simplified Chinese)** and **Bahasa Melayu**. Buyer and seller interface text updates immediately, and the choice is saved in this browser across refreshes and sign-in/role changes. No database or translation-service configuration is needed.

Form values, bids, prices, vehicle identities, seller notes and messages retain their original stored values. See [the localization guide](docs/localization.md) for coverage, fallback behavior and adding translations.

## Other website asking-price comparisons

Buyers can compare dated Mudah.my, Carlist.my and Carro references on vehicle details and auction pages. Sellers get the same panel in **Create listing → Pricing** and **Manage listing**, with the difference from their draft asking/Buy Now price. The panel shows source prices, observation dates, mileage, statuses, links, and an explicitly limited comparable range/median. Broader years and specifications are labelled separately; sold/pending/old references do not enter the comparable summary.

The current local phase includes 14 manually recorded references from 18 November 2026. This is saved reference data, not a live feed. Missing model/specification records stay empty. Run `npm run market:import -- path/to/references.json` to merge newly checked observations into `data/local/market-references.json`; the existing marketplace and photos are unchanged. Use **Reload references** after importing. See [the comparison guide](docs/market-comparisons.md) for examples, matching rules, data limitations and the MySQL integration contract.

## Offline machine-learning experiment

The Malaysian Kaggle CSV can now be prepared and evaluated reproducibly. Run `npm run ml:prepare`, `npm run ml:test`, and `npm run ml:train` from the root. The original dataset stays unchanged; prepared records, exclusions, review flags, grouped split assignments, model comparisons, and prediction errors are saved under `ml/`.

The ML component uses an isolated Python environment; the marketplace remains JavaScript. It compares a median-price baseline, Linear Regression, Random Forest, and CatBoost, selects using grouped cross-validation, and evaluates the selected model on a held-out test partition. It includes an offline prediction command with coverage checks. The saved model now supports the local API as an explicitly historical experiment; no current-market accuracy is assumed.

Read [the ML setup guide](ml/README.md) and [the generated experiment report](ml/reports/report.md). The `.env` price provider remains unchanged; experimental model output is not silently used in auctions.

## Migration validation

- Production build succeeds; Vite reports the existing large frontend bundle. Page-level code splitting remains a future optimization.
- All 51 application/backend tests pass, covering auctions, quote changes/concurrency, persistence, pricing/photos, Socket.IO, dated market comparisons, reference imports, language preferences, and translated buyer/seller rendered panels. The offline ML workflow also has its own tests.
- Application formatting checks pass.
- HTTP checks through Vite confirm the HTML shell, API health, price-estimation proxy, and an upload → saved listing → served image round trip. Generated verification records and images are cleaned up after the check.
- Browser automation was unavailable in the migration session, so rendered-screen verification was not performed.
- npm audit reports 5 high-severity findings in the existing Vite development-tool dependency chain (picomatch, fdir, tinyglobby, Vite, and the React plugin). No forced major-version dependency changes were applied during this language conversion.

## Listing drafts

An approved seller's unfinished listing is saved automatically in this browser, separately for each account. Leaving the creation page or refreshing preserves entered details, asking/starting/reserve prices, photo references and their order, document demo selections, promotion selection, and wizard step. Open **Seller dashboard > Continue draft** to resume. **Create listing** also resumes the same unfinished draft; there is one draft per account in this browser.

Successful publication clears the submitted draft; failed publication retains it. Discarding requires confirmation and removes only the draft, retaining uploaded image files. Uploads completing after navigation merge into the draft; uploads from a cleared draft cannot recreate it. A later edit is retained if an earlier publication finishes after navigation. ML estimates are not cached in drafts: request a fresh preview if desired, and publication always recomputes trusted server output.

Drafts are browser-local and do not sync across devices. Clearing this site's browser storage removes them. Storage failures show an unsaved warning; keep the form open in that case. Drafts never become public listings or auctions until publication, and server approval, validation and ownership checks still apply. Use one editor tab per account when working on a draft.
