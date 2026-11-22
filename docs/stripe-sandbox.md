# Stripe Sandbox deposits

The trial site can send a reserved buyer to Stripe-hosted Checkout with a test card. Ebidcar uses the saved deposit amount in MYR. A verified Stripe event marks the deposit paid and starts inspection. The main app uses its configured payment provider.

## Start the trial after restarting Windows

Copy each numbered block into a separate PowerShell terminal. Keep all three terminals open while testing. The existing trial database and Stripe settings carry over after a restart.

### 1. Start trial MySQL

```powershell
Set-Location -LiteralPath 'C:\Users\alvin\Ebidcar'
& .\.cache\mysql-test\mysql-8.4.13-winx64\bin\mysqld.exe --defaults-file="$PWD/data/mysql-relational-trial/my.ini" --console
```

Wait for MySQL to report that it is ready for connections on port `13307`. If the trial MySQL instance is already running, go straight to step 2.

### 2. Start the Ebidcar trial API

```powershell
Set-Location -LiteralPath 'C:\Users\alvin\Ebidcar'
node --env-file=data/mysql-relational-trial/.env server/index.js
```

Run `npm.cmd run build` from the project folder before this step if you changed the frontend or if the `dist` folder is missing.

### 3. Start the Stripe webhook listener

```powershell
Set-Location -LiteralPath 'C:\Users\alvin\Ebidcar'
& .\.cache\stripe-cli\v1.55.14\stripe.exe listen --events checkout.session.completed,checkout.session.async_payment_succeeded --forward-to http://127.0.0.3:13002/api/payments/stripe/webhook
```

If Stripe CLI asks you to sign in, follow the setup below and select the same Sandbox as the test key in the trial `.env`. Once the listener is ready, open the [Ebidcar trial site](http://127.0.0.3:13002).

## Enable checkout on the trial site

1. Open or create a Stripe Sandbox and get its test secret key. [Stripe testing setup](https://docs.stripe.com/testing)
2. Open PowerShell in the project folder and sign in using the local Stripe CLI. Use the CLI’s `switch` command to select the sandbox that issued your test key. [Stripe CLI sign-in](https://docs.stripe.com/cli/login)
3. Start event forwarding and keep that terminal open while testing.

```powershell
$stripeCli = '.\.cache\stripe-cli\v1.55.14\stripe.exe'
& $stripeCli login
& $stripeCli switch
& $stripeCli listen --events checkout.session.completed,checkout.session.async_payment_succeeded --forward-to http://127.0.0.3:13002/api/payments/stripe/webhook
```

4. Add these settings to `data/mysql-relational-trial/.env`. Use the sandbox test key and the webhook signing secret shown by this forwarding session.

```dotenv
PAYMENT_PROVIDER=stripe-sandbox
STRIPE_SECRET_KEY=sk_test_replace_me
STRIPE_WEBHOOK_SECRET=whsec_replace_me
STRIPE_APP_ORIGIN=http://127.0.0.3:13002
```

5. Build the frontend and restart the trial API. Run the server command when the trial API port is free. [Trial database setup](mysql-migration.md#open-the-trial-site)

```powershell
npm.cmd run build
node --env-file=data/mysql-relational-trial/.env server/index.js
```

## Try a payment and refund

Create a pending reservation in the trial site and sign in as its buyer. **Pay Deposit** opens Stripe Checkout. Checkout uses the payment methods enabled in the selected Sandbox. Enable Cards there to run the card test. Use a Stripe test card with a future expiry and a three-digit security code. Try a decline card first, then the success card in the same checkout. [Payment method settings](https://docs.stripe.com/payments/payment-methods/dynamic-payment-methods#dashboard-settings) [Stripe test cards](https://docs.stripe.com/testing#cards) [Decline cards](https://docs.stripe.com/testing#declined-payments)

After a successful payment, the app updates when its server processes the signed Checkout event. The same event can be delivered again safely. Returning from checkout while the event is still on its way shows a waiting message.

To test refunds, cancel during the inspection window. Ebidcar requests a Stripe Sandbox refund and waits for the provider’s confirmation before opening the listing for relisting. The same process applies to inspection timeout or an upheld inspection dispute. A confirmation received after the reservation deadline triggers a sandbox refund and keeps the reservation closed. If Stripe reports a failed refund, the transaction shows that the refund needs review.
