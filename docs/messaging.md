# Messages, saved cars and notifications

These features now persist per account through the local API in `data/local/marketplace.json`. MySQL is still deferred. Existing listings, photos, accounts and orders are preserved; an optional `activity` object is added when activity first occurs. Old browser-only conversations and alerts were not stored and cannot be recovered.

## Try it locally

1. Sign in with an approved seller account and submit a listing. An admin must approve it in **Moderation** before buyers can find it or start a conversation. Return this session to the seller workspace. See [listing review](listing-reviews.md).
2. Use another browser profile or a private window to sign in with a different normal account. Open that listing and select **Contact Seller**.
3. Send a message. The seller can open **Messages** and reply. Both sessions receive updates through Socket.IO, with reconnect refresh and a five-second polling fallback. There are no automatic replies or simulated typing indicators.
4. Refresh either page, sign out and back in, or restart the API. Conversations, read status, notifications and saved favourites remain available to their account.
5. Use **Report** on an incoming message. An admin can open **Message reports** to resolve or dismiss it. Only the reported message is shown to the admin; the other participant is not shown the reporter or report reason. Review changes the report status and does not suspend an account.

Messaging requires a real registered owner. Unclaimed sample sellers cannot receive messages; their Contact Seller action explains that messaging is unavailable. Use a listing published by your approved seller for testing. Conversations about deleted listings remain readable, but new replies are refused.

English, Simplified Chinese and Malay are supported. User messages and seller names remain as authored. Quick prompts use the selected interface language.

## Server contract

`GET /api/listings` includes an account-scoped `activity` projection: participant conversations, the account's favourites and notifications, and its current chat restriction. Guests and admins receive an empty personal activity projection. Conversation IDs are references, not permissions. Every conversation mutation checks its participants against the cookie session, and every notification/favourite mutation is scoped to that account. Client-supplied sender roles or buyer IDs cannot impersonate another participant.

| Endpoint | Operation |
| --- | --- |
| `POST /api/conversations` | Open or resume a conversation using `carId` |
| `POST /api/conversations/:id/messages` | Send `text` with a stable `clientMessageId` for safe retries |
| `POST /api/conversations/:id/read` | Mark through a visible message `sequence` using `through` |
| `POST /api/conversations/:id/messages/:mid/report` | Report an incoming message with an allowed `reason` |
| `PUT /api/favourites/:id` | Set an explicit `saved` boolean |
| `POST /api/notifications/:id/read` | Mark an owned notification read, or `all` with an optional audience |
| `GET /api/admin/message-reports` | Admin report queue, including review history |
| `POST /api/admin/message-reports/:id` | Admin changes an open report to `resolved` or `dismissed` |

Mutations require the existing `X-Ebidcar-Request: 1` header. Messages are plain text, limited to 2,000 characters and 30 attempts per account per minute. The existing contact-sharing heuristic runs on the server; three blocked attempts pause sending for 45 seconds. Restrictions survive refresh and restart. Contact exchange requires the matching buyer's demo deposit status, transaction step 4 or later, and both participants' saved consents. These heuristics and demo payment steps do not establish real-world identity or payment confirmation.

Each accepted message has a monotonically increasing conversation sequence. Read requests carry the last visible sequence, so messages arriving concurrently stay unread. Reusing a sender's message request ID with identical text returns the existing result; changing its text is rejected. Socket.IO carries generic invalidations only; clients retrieve private content from their authorized HTTP snapshot.

## Notification delivery

Message, new bid/outbid, auction result, reservation, deposit expiry, demo deposit payment, next-bidder offer and seller-application decision alerts are captured in the same serialized write as their business event. Alert keys prevent duplicates on repeated checks or restarts. Alerts appear in the account's Notifications page and can be read after signing in. Marking a message alert read leaves the conversation's read position unchanged.

The server checks auction and deposit deadlines at startup and every five seconds while running. Sellers and genuine bidders receive the auction result. The winner receives a reservation alert while payment is due. If the server restarts after both deadlines, it records the expired purchase and sends the expiry alert.

Saved cars generate an ending-soon alert if the server checks them during the final ten minutes. Starting the server during that window can still generate the reminder. After the deadline, overdue processing records the result instead. Alerts are delivered in the app.

The local file repository remains single-process. A future MySQL implementation needs transactional messages/read positions, account-scoped favourites, reports and a notification outbox committed with business events, plus shared event distribution and a durable deadline worker. Keep private content out of global Socket.IO broadcasts.
