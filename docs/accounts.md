# Accounts and access

Register through the top-bar **Register** link with your name, email and password (8 to 128 characters). Public registration creates a normal account with buying and bidding access. There is no seller/admin selector. The form follows the URL, so clicking Register from the login page immediately opens registration. Admin accounts can only be created by the local operator.

Use separate browser profiles, or a normal window and a private window, to test different accounts simultaneously. Tabs in one browser profile share the session cookie. Reloading the page or restarting the API retains a valid session. Logout revokes it. Sessions expire after seven days. The next snapshot refresh detects logout, expiry, or a different account in another tab and clears personal browser state.

## Test a complete flow

1. Register a normal account, then open **Become a seller** in the navigation or profile. Submit a seller display name, individual/dealer type, city/state, Malaysian contact number, selling plans and confirmation that you are authorised to sell your listings.
2. In another browser profile, log in as an admin and open **Seller applications**. Approve the profile or reject it with a reason. Approved users can open **Seller dashboard** and create listings. They can still buy and bid on other users' cars with the same account. New accounts have no inherited sample listings.
3. Check that the seller sees their listing and purchase details, while another seller cannot edit, delete, end, or relist it.
4. Use **Demo: end auction now** on the owner's management page to test auction settlement. The buyer pays the demo deposit and chooses how to proceed after inspection. Each party controls their own contact consent and handover confirmation.
5. Open **Account settings** in the top bar and use **Account security** to change a password. All sessions for that account are revoked; log in again with the new password.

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

## Contact verification and self-service recovery

Open **Account settings → Contact verification**. Buyers and sellers can select the gear in the top bar. Admins can select **Account settings** from the admin menu. Select **Send verification link**, open the message, and confirm the link while signed in to the account that requested it. Verifying the email address enables **Forgot password?** on the login screen. Request a reset there, open the new link, set a password, and log in again. Reset revokes every session for that account. Accounts with an unverified address can use operator recovery.

Email links expire after 30 minutes. The server stores only their hashes and accepts each link once. A new link replaces the previous link after a one-minute resend cooldown. If delivery fails, the previous unexpired link can still be used. The reset request shows the same confirmation for any valid address. Email ownership verification, seller approval and vehicle verification remain independent.

### Test email locally

Set these variables in the server's active `.env` file and restart the API.

```dotenv
ACCOUNT_EMAIL_PROVIDER=outbox
ACCOUNT_APP_ORIGIN=http://localhost:8443
```

Use `http://127.0.0.3:13002` as the origin for the standalone Stripe trial. The origin must match the site where the account is signed in. Open the newest `.txt` message in `account-mail-outbox` under the configured data directory and open its link. On the main MySQL setup that folder is `data/mysql-relational/main/files/account-mail-outbox/`. The outbox is restricted to loopback development and contains private test links. Keep it out of public folders. The app sends test messages only to this local folder.

### Configure real delivery

Verify a domain you control in Resend and create a sending key. Set these values in the server's active private environment file.

```dotenv
ACCOUNT_EMAIL_PROVIDER=resend
ACCOUNT_APP_ORIGIN=https://your-ebidcar-site.example
ACCOUNT_EMAIL_FROM=accounts@your-verified-domain.example
RESEND_API_KEY=your-sending-key
```

Restart the API and verify an account email from **Account settings**. Then request a reset and check the email through to the new login. For same-device testing on Windows, set the Stripe trial origin to `http://127.0.0.3:13002` so its links open that instance. For a deployed site, set the public HTTPS origin. In Resend, keep click tracking off for these links and use the `purpose` tag to find password reset or verification messages in the delivery logs. [Verified sending domains](https://resend.com/docs/dashboard/domains/introduction)

With `ACCOUNT_EMAIL_FROM=onboarding@resend.dev`, sign in to Ebidcar with the email address on your Resend account. To deliver to other addresses, configure a sender on your verified domain. [Resend test sender restriction](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain)

After email verification, a user can request an SMS code for a Malaysian mobile number. Configure a Twilio Verify service with SMS enabled for Malaysia and set `TWILIO_VERIFY_SERVICE_SID`, `TWILIO_VERIFY_API_KEY_SID`, and `TWILIO_VERIFY_API_KEY_SECRET` on the server. The app saves the phone number only after the provider approves its code. It keeps the previous verified number during an uncompleted change. The new code must be entered within ten minutes and has at most five attempts. Codes are limited to one send per minute and five sends per account per day. Verified phone numbers are private to their accounts. [Twilio Verify setup](https://www.twilio.com/docs/verify/api/verification)

## Local administration and operator recovery

These commands require access to the local project files. Stop the API first; the JSON repository supports one writer. The command refuses to run when the configured API port is in use. It uses the same `LOCAL_DATA_DIRECTORY` setting as the API.

```powershell
npm.cmd run accounts -- create admin admin@example.com "Project Admin"
npm.cmd run accounts -- reset-password seller@example.com
```

Create accepts `buyer` or `admin`; seller access goes through the review queue. Create and reset generate a random temporary password, display it once in your terminal, and never take a password in command-line arguments. Keep that password private and change it after login. Reset revokes every existing session and clears outstanding account verification and password reset challenges.

All roles can use **Account settings** at `#/account` to change the generated password.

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
| `GET /api/auth/contact-options` | Read delivery availability and the signed-in account's pending phone verification |
| `POST /api/auth/email/request` and `/api/auth/email/verify` | Send and redeem a link for the signed-in account's email |
| `POST /api/auth/password/request` and `/api/auth/password/reset` | Send a reset link to a verified address, then redeem it and revoke the account's sessions |
| `POST /api/auth/phone/request` and `/api/auth/phone/verify` | Start an SMS challenge and confirm the provider-verified phone for the signed-in account |
| `GET /api/admin/users` | Admin-only account list and moderation history |
| `POST /api/admin/users/:id/status` | Admin suspension or reinstatement with a reason and expected status version |

Listing writes require the owning seller (or an operator admin for moderation). Uploads belong to their uploader; other sellers cannot attach or delete them. Public snapshots contain listings and pseudonymous bid history. `managedIds` reflects the current account. Orders and offers are limited to the owning seller and relevant buyer; admins can inspect them. Restrictions are limited to the current account, with admin access for testing. Passwords, hashes, email addresses of other users, and session collections are excluded from public responses. Socket.IO broadcasts only invalidations; clients refetch their own authorized snapshot.

## Remaining development boundaries

Chat, favourites, notifications and message reports persist per account. New listings require a saved admin decision. Admin overview metrics and the auction CSV use data from the configured marketplace repository. Deposits and transaction contact sharing use demo values. Account phone verification saves a private phone number. MFA remains future work. See [messaging](messaging.md) and [listing review](listing-reviews.md).

For deployment, use transactional storage and a shared rate limiter if running multiple API instances. Configure HTTPS, activate the live contact providers and complete provider-confirmed payments. Follow the [OWASP password recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html) and [session management guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).
