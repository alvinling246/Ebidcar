# Ebidcar acceptance test

Use this worksheet to observe a first-time seller, administrator, and two buyers completing a listing, auction, and deposit. Give each tester only their assigned task card. Keep the expected outcomes below for the observer. [Participant task cards](fyp-participant-tasks.md)

## Participant session

- **Status** Pending first-time participants.
- **Session date and build**
- **Seller, admin, and buyer participant IDs**

## Observer worksheet

Record **Pass** when the user completes the task independently, **Needed help** when they complete it after a hint, and **Blocked** when they cannot complete it. Note the screen, exact wording, and any hint you gave. Ask what the participant expected to happen before explaining the next action.

| Checkpoint | Expected outcome | Outcome, time, and observations |
| --- | --- | --- |
| Seller attempts the wrong listing | Both the make/model and colour differences are identified. Submission stops and the error comes into view. | |
| Seller corrects the draft | The uploaded photo stays with the draft. The corrected listing enters private review. | |
| Admin returns it for correction | The seller can find the reason and reopen the same listing. Buyers still cannot see it. | |
| Admin approves the revision | The admin confirms the current gallery. Approval starts the public auction. | |
| Two buyers bid | Each session sees the latest bid without a reload. The higher bidder gets the reservation. | |
| The winner pays in Stripe Sandbox | The successful deposit returns the buyer to Ebidcar and opens inspection. | |

## Facilitator setup

From the Ebidcar folder on the test laptop, start the isolated session in PowerShell when testers are present. If the app has changed since the last build, run `npm.cmd run build` first.

```powershell
& .\.cache\workflow-rehearsals\start-participant-session.ps1
```

The launcher prints the local site and the path to a fresh `participant-accounts.txt`. That file contains the four test logins and the path to this session’s practice photo. Keep the terminal open during testing and press **Ctrl+C** when the session ends. [Local launcher](../.cache/workflow-rehearsals/start-participant-session.ps1)

1. Sign in with one browser profile for each role. Keep both buyers’ auction pages open during bidding. [Stripe Sandbox setup](stripe-sandbox.md)
2. Give the seller the original practice photo and these details for the first submission. Use a 2022 Proton Saga 1.3 Premium in white, 38,000 km, automatic, petrol, in Selangor. Use RM50,000 asking, RM40,000 opening bid, and RM45,000 reserve. [Original practice photo](../.cache/listing-photo-vision/black-myvi-original.jpg) · [Photo source](https://commons.wikimedia.org/wiki/File:Perodua_Myvi.jpg)
3. After the first submission attempt, provide the corrected vehicle details if the seller asks. The car is a black 2022 Perodua Myvi 1.5 AV with a 1.5-litre engine. Keep the photo and the other values. For the revision, the practice car has a small scuff on the rear bumper that the seller can disclose in the notes.
4. Cue Buyer 1 to bid RM45,100 first. When Buyer 2 sees it, cue them to bid RM45,300. Close the auction with the seller’s demo control after both screens show the final bid. The winning buyer sees a RM2,300 deposit and uses a Stripe test card. [Stripe test cards](https://docs.stripe.com/testing#cards)
5. Save observations in the worksheet. Use participant IDs and keep login and payment details out of notes and screenshots.

## Scripted rehearsal results

The scripted rehearsal passed on 4 December 2026 and again on the current build on 5 December. The rerun used four independent Chrome sessions, fresh test accounts, isolated MySQL, and Stripe Sandbox.

| Checkpoint | Result | Observed in Chrome and verified against the API |
| --- | --- | --- |
| Seller attempts the wrong listing | Pass | Ebidcar identified the black Myvi in the white Saga draft. Submission returned HTTP 422, focused the error on Photos, and created no listing. |
| Seller corrects the draft | Pass | The corrected Myvi listing kept its photo and prices. It entered review and public access returned HTTP 404. |
| Admin returns it for correction | Pass | The admin entered a reason requesting condition and defect notes. The seller could read the reason and add notes to the same listing. |
| Admin approves the revision | Pass | Approval required confirmation of the gallery. The auction went live after approval and MySQL retained both decisions. |
| Two buyers bid | Pass | RM45,100 and RM45,300 appeared across both sessions without a reload. The higher bidder received the reservation. |
| The winner pays in Stripe Sandbox | Pass | Stripe Checkout confirmed the RM2,300 test deposit. Ebidcar accepted the signed webhook, opened inspection, and showed the payment to the seller. |

The seller could still advance from Photos to Pricing after seeing a photo warning. During the participant session, observe whether sellers know where to correct the details as soon as the warning appears.

[5 December verification log](../.cache/workflow-rehearsals/full-demo-1796402288446/evidence/verification.json) · [Photo mismatch](../.cache/workflow-rehearsals/full-demo-1796402288446/evidence/01-seller-photo-mismatch.png) · [Admin rejection](../.cache/workflow-rehearsals/full-demo-1796402288446/evidence/04-seller-rejection-reason.png) · [Live bid](../.cache/workflow-rehearsals/full-demo-1796402288446/evidence/buyer-live-bid.png) · [Inspection opened](../.cache/workflow-rehearsals/full-demo-1796402288446/evidence/buyer-inspection-open.png)
