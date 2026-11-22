# Accounts and access

Register through the top-bar **Register** link with your name, email and password (15 to 128 characters). Public registration creates a normal account with buying and bidding access. There is no seller/admin selector. The form follows the URL, so clicking Register from the login page immediately opens registration. Admin accounts can only be created by the local operator.

Use separate browser profiles, or a normal window and a private window, to test different accounts simultaneously. Tabs in one browser profile share the session cookie. Reloading the page or restarting the API retains a valid session. Logout revokes it. Sessions expire after seven days. The next snapshot refresh detects logout, expiry, or a different account in another tab and clears personal browser state.

## Test a complete flow

1. Register a normal account, then open **Become a seller** in the navigation or profile. Submit a seller display name, individual/dealer type, city/state, Malaysian contact number, selling plans and confirmation that you are authorised to sell your listings.
2. In another browser profile, log in as an admin and open **Seller applications**. Approve the profile or reject it with a reason. Approved users can open **Seller dashboard** and create listings. They can still buy and bid on other users' cars with the same account. New accounts have no inherited sample listings.
3. Check that the seller sees their listing and purchase details, while another seller cannot edit, delete, end, or relist it.
4. Use **Demo: end auction now** on the owner's management page to test auction settlement. The buyer pays the demo deposit and chooses how to proceed after inspection. Each party controls their own contact consent and handover confirmation.
5. Use **Profile → Account security** to change a password. All sessions for that account are revoked; log in again with the new password.

Bids and Buy Now always use the session's account ID. Approved sellers can buy other sellers' cars; they cannot bid on or buy their own listings. A seller can offer an expired purchase to the next eligible bidder, but only that invited buyer can accept or decline on the auction page. A user cannot lift their own restriction; the testing reset endpoint requires an admin session.

## Seller approval

Seller applications persist in `marketplace.json`. A user can have one pending application. Pending or rejected users cannot create listings or upload listing photos. They retain buying access while waiting. Rejection requires an explanation, shown to the applicant, who can resubmit corrected details. Resubmissions create new records; prior decisions remain in the admin history. Concurrent reviews cannot overwrite an earlier decision.

Only the applicant and admins can read the application contact number and description. An approval records its reviewer and server time, and adds a `sellerApproved` capability to the same account; its canonical role stays `buyer`. Existing sessions pick up approval through snapshot refresh and real-time invalidations. The buyer workspace includes a seller-dashboard link after approval. The seller workspace links back to buying; account IDs and purchases stay the same.

New listings use the approved seller display name and show **Approved seller profile**. This is a manual review of submitted profile information; identity-document checks, vehicle ownership checks, and phone OTP verification are separate and are not claimed by this badge. Do not enter identity card numbers or banking details in the application. Existing legacy `role: seller` accounts retain their established access for compatibility, but do not receive a new admin-review record or approval badge automatically.

## Suspend or reinstate an account

Use **Admin → Users** to find a registered account. Select **Suspend account** or **Reinstate account** and provide a reason. Each decision saves the account, administrator, time, and reason in the admin history and posts a private in-app notification. The same account keeps its sessions and seller approval. Administrator accounts are protected from these actions.

Suspension pauses the account's marketplace activity. The user can sign in, read their history, report messages, and continue existing transactions through demo payment, appeals, consent, and progress controls. New bids, purchases, offer acceptances, conversations, messages, seller applications, and listing or photo changes are blocked. Existing published auctions and accepted bids still settle under the usual rules. A suspended seller's pending listing requires reinstatement before it can be approved.

For a local check, open the site in separate admin and buyer browser profiles. Suspend the buyer, then check the banner and notification in the buyer session and try to place a new bid. If the buyer already has a reservation, check that it remains visible and that its demo deposit can still be paid. Reinstate the buyer and confirm that they can bid again on an eligible listing.

## Existing demo listings

Existing listings, prices, galleries, bids, purchases and legacy buyer IDs are preserved. Registration never silently claims their ownership. The earlier shared `you` buyer is a legacy demo identity and is not transferred to a new buyer.

To manage your previously created seller listings, first register and obtain seller approval for the intended account, then stop `npm run dev` with Ctrl+C. From the project folder run:

```powershell
npm.cmd run accounts -- claim-legacy seller@example.com
```

Replace the email with your registered seller email. This explicitly assigns all listings previously marked `demo-seller`, including the four original managed samples, and their unowned referenced uploads to that seller. Other sample sellers remain public examples. Running it again assigns zero listings. Restart `npm.cmd run dev` afterwards.

## Local administration and password recovery

These commands require access to the local project files. Stop the API first; the JSON repository supports one writer. The command refuses to run when the configured API port is in use. It uses the same `LOCAL_DATA_DIRECTORY` setting as the API.

```powershell
npm.cmd run accounts -- create admin admin@example.com "Project Admin"
npm.cmd run accounts -- reset-password seller@example.com
```

Create accepts `buyer` or `admin`; seller access goes through the review queue. Create and reset generate a random temporary password, display it once in your terminal, and never take a password in command-line arguments. Keep that password private and change it after login. Reset revokes every existing session. There is no public password-reset endpoint or email delivery yet.

Admin navigation includes **Account security** for changing the generated password. Buyers and sellers can use the same page at `#/account` or the form in their profile.

## Storage and request contract

`marketplace.json` contains optional `accounts`, `sessions` and `sellerApplications` collections alongside the existing schema-2 data. Accounts store salted scrypt password hashes (N=32768, r=8, p=3). Sessions store SHA-256 hashes of random 32-byte tokens, account IDs, and expiry times. Raw passwords and raw session tokens are never persisted. Keep local data private; hashes and sessions must not be committed or exposed through static hosting.

The session cookie uses HttpOnly, SameSite=Strict, Path=/ and a seven-day Max-Age. `NODE_ENV=production` also enables Secure, so production requires HTTPS. Local development uses HTTP on the usual Vite/API ports. The browser API adapter sends credentials to the same origin. Cookie-authenticated mutations and authentication requests require `X-Ebidcar-Request: 1`; cross-site requests are rejected and this API does not enable CORS. Auth endpoints have a per-IP limit of 30 attempts per 15 minutes in the single server process. The limit resets on process restart.

| Endpoint | Result |
| --- | --- |
| `GET /api/auth/session` | Current public account or `user: null` |
| `POST /api/auth/register` | Register a normal account and issue a session cookie |
| `POST /api/auth/login` | Verify credentials and issue a fresh session |
| `POST /api/auth/logout` | Revoke current session and clear cookie |
| `GET /api/seller-applications/me` | Read the current account's latest application |
| `POST /api/seller-applications` | Submit a normal account's seller application |
| `GET /api/seller-applications` | Admin-only review queue and history |
| `POST /api/seller-applications/:id/review` | Admin-only atomic approve/reject decision |
| `POST /api/auth/password` | Verify `currentPassword`, set `newPassword`, revoke all sessions |
| `GET /api/admin/users` | Admin-only account list and moderation history |
| `POST /api/admin/users/:id/status` | Admin suspension or reinstatement with a reason and expected status version |

Listing writes require the owning seller (or an operator admin for moderation). Uploads belong to their uploader; other sellers cannot attach or delete them. Public snapshots contain listings and pseudonymous bid history. `managedIds` reflects the current account. Orders and offers are limited to the owning seller and relevant buyer; admins can inspect them. Restrictions are limited to the current account, with admin access for testing. Passwords, hashes, email addresses of other users, and session collections are excluded from public responses. Socket.IO broadcasts only invalidations; clients refetch their own authorized snapshot.

## Remaining development boundaries

Chat, favourites, notifications and message reports persist per account. New listings require a saved admin decision. The overview charts and auction reports use sample data. Deposits and contact numbers are demonstrations. Email and phone verification, email recovery, MFA, and MySQL are future work. See [messaging](messaging.md) and [listing review](listing-reviews.md).

For deployment, replace the single-process repository and in-memory rate limiter with shared transactional storage, configure HTTPS, and add verified email/recovery and provider-confirmed payments. Follow [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) and [session management guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).
