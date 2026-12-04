# Listing review

New listings require an admin decision before their auction starts. Seller-profile approval grants permission to submit listings; listing approval checks each advertisement. Neither approval verifies vehicle ownership, identity, documents or mechanical condition.

## Test the workflow

1. Sign in with an approved seller account. Choose **Create listing**, complete the five steps, then **Submit for review**.
2. The seller dashboard shows **Pending review**. **Manage** shows the submitted photos/details and **Revise and resubmit**. The listing has no running countdown and is excluded from public marketplace snapshots, direct listing reads, bidding, Buy Now and new buyer conversations.
3. In another browser profile, sign in as an admin. Open **Moderation**. Compare the photos with the declared make, model and colour. The review card shows any automated findings and links to the full-size images.
4. Confirm the photos match, then select **Approve and start auction**. The full selected 1–7 day duration starts at the server's approval time. Buyers can now find and bid on the listing. The seller receives a saved notification.
5. On another pending listing, enter a reason and choose **Reject listing**. The seller sees the reason and can revise the same listing, including vehicle details, photos, notes, prices and duration, then resubmit. The server recomputes its price estimate from the submitted details. Manual prices remain available when the model cannot estimate.
6. Refresh pages or restart the API. Queue state, reasons, reviewer/time audit records and notifications remain saved. History remains in the admin queue even after a seller deletes an eligible listing.

Use separate browser profiles for seller, admin and buyer accounts. Admin accounts are created with the existing offline operator command; see [accounts](accounts.md). The workflow does not create an admin automatically.

## Changes to an approved listing

Before customer bidding or an active purchase, revising a review-managed listing returns it to **Pending review** and pauses public availability. The corrected version requires a new approval. Its new countdown starts at that approval, using the selected duration. A simple price/gallery/reserve/Buy Now PATCH also requeues material changes. Unchanged values do not create a new review.

## Photo and vehicle details

The seller's photo step shows the declared make, model and colour alongside the gallery. **Check photo details** lets the seller check those values before submitting. Ebidcar checks the current gallery again on submission. An exact match to a vetted reference photo can block submission if that photo shows a different model or colour. The seller can fix the details or replace the photo and keep working in the same draft.

The default check compares normalized uploads with the small local reference catalogue. With `LISTING_PHOTO_VISION=ollama`, the check also uses `qwen3-vl:2b-instruct` through the loopback Ollama service. It inspects the first two uploaded photos outside the reference catalogue for body paint and readable model badges. Place clear exterior photos first. Model findings are advisory. Admins inspect every gallery and confirm the current revision before approving. Unclear images and service outages go to the same admin review.

Start Ollama on `127.0.0.1:11434`, pull the model, set `LISTING_PHOTO_VISION=ollama` in the API environment, and restart the Ebidcar API. The first check may take longer as the model loads. [Ollama Windows setup](https://docs.ollama.com/windows) · [Vision model](https://ollama.com/library/qwen3-vl:2b-instruct)

For the portable Windows setup under `.cache/listing-photo-vision`, open a terminal in the project folder and run:

```powershell
$ebidPhotoCache = (Resolve-Path '.cache/listing-photo-vision').Path
$env:OLLAMA_HOST = '127.0.0.1:11434'
$env:OLLAMA_MODELS = Join-Path $ebidPhotoCache 'models'
$env:OLLAMA_NO_CLOUD = '1'
& (Join-Path $ebidPhotoCache 'runtime/ollama.exe') serve
```

Once a genuine customer bid or an active purchase exists, material edits and review resubmission are refused atomically. The seller can continue the existing auction/transaction. An unchanged approved listing can use the existing explicit relist flow after an eligible auction/deposit failure, retaining its selected duration. If an expired Buy Now order is followed by a revised submission, that order is archived before the new review begins.

Review edits use their opened revision. If an admin decision or another edit changes that revision, the seller must reload before resubmitting. Admin decisions also carry the revision they reviewed: two simultaneous decisions cannot both commit, and a stale review cannot approve changed content. A bid/edit race commits one valid outcome: either the bid locks the details or the edit returns the listing to review and bidding is refused.

Existing listings saved before this feature retain their published status, deadlines, orders and original editing rules. They are not silently added to the review queue or reseeded. Create a new listing to test the complete review flow.

## Storage and API

The existing schema-2 file stores an optional `moderation` object on new listings and an append-only `listingReviewHistory` array. Review history records listing/seller IDs, submitted revision, decision, reason, reviewer, and server timestamps. It preserves decision metadata rather than copies of every historical advertisement/photo. Listing deletion does not delete these audit records. Test workspaces are isolated; developer data and uploads are preserved.

| Endpoint | Result |
| --- | --- |
| `POST /api/listings` | Create a private `pending_review` listing with `endsAt: null` |
| `GET /api/admin/listing-reviews` | Admin-only current listings and decision history |
| `POST /api/listings/photo-check` | Seller checks their own uploaded `photos` with `brand`, `model` and `colour` and optional owned `listingId` |
| `POST /api/admin/listing-reviews/:id` | Admin decision using `decision`, `expectedRevision`, `photoDetailsConfirmed: true` on approval, and `reason` on rejection |
| `POST /api/listings/:id/resubmit` | Owner submits complete validated details with `expectedRevision` |
| `GET /api/listings` and `GET /api/listings/:id` | Pending/rejected records and their review metadata are visible only to their owner and admins |

Unsafe requests require the existing same-origin header and cookie session. Roles and ownership are derived server-side. A client cannot approve itself by supplying status, ownership or moderation fields. Review, auction initialization, audit records and seller notifications commit through the same serialized repository write. Socket.IO broadcasts generic invalidations; the browser refreshes its own authorized snapshot, with polling fallback.

Photo findings and approval confirmations are visible to the owning seller and admins through private moderation records. Existing chat history uses the last published car snapshot during a review pause. New messages are paused until the listing is published again.

MySQL remains deferred. Its eventual adapter must preserve revision checks, participant projections, audit retention and notification capture inside the same database transaction as the decision.
