# Savor

Savor is a food marketplace with a Next.js frontend and a NestJS API. Customers
can create accounts, vendors can register and run a storefront, and public menus
are served from a SQLite database.

## Requirements

- Node.js 20 or later
- npm

## Local development

From the `my-app` directory:

```powershell
npm install
Copy-Item backend\.env.example backend\.env
```

The local SQLite URL is configured by default as `file:./dev.db`, which stores
the database at `backend\prisma\dev.db`. You can use it as-is for development.
If you use a different database, set `DATABASE_URL` in `backend\.env`.

For local development, the API generates a temporary session secret if
`JWT_SECRET` is missing or still has the example value. Sessions will expire
when the API restarts. For production, set `JWT_SECRET` to a unique random
value of at least 32 characters. Then initialize the local database:

```powershell
npm run db:push
```

Account registration now requires email verification. Configure `SMTP_HOST`,
`SMTP_PORT`, `SMTP_USER`, and `SMTP_PASS` in `backend\.env` to send verification
codes. For Gmail, use `smtp.gmail.com`, port `465`, your Gmail address, and a
Google App Password (enable 2-Step Verification in the Google account first).
`MAIL_FROM` is optional and defaults to `SMTP_USER`. Six-digit verification
codes expire after 10 minutes; users can request a replacement code from the
signup page. SMTP must be configured in `backend\.env` in both development and
production. Without valid SMTP settings, signup returns a configuration error
instead of printing the verification code to the API terminal. Never commit
SMTP credentials. Set `CONTACT_EMAIL` in `backend\.env` to the inbox that
should receive messages sent from the contact dialog.
Run `npm run db:push` after updating the app to synchronize an existing local
database with schema changes.

Start the backend and frontend in separate terminals:

```powershell
npm run dev:api
npm run dev
```

To run the compiled backend, build it before starting it:

```powershell
npm run build:api
npm run start:prod --workspace savor-api
```

The production start script also builds the API before launching
`backend\dist\main.js`. For local development, use `npm run dev:api` instead;
do not run a separate TypeScript watcher and production server against the same
`dist` folder at the same time.

The frontend runs at `http://localhost:3000`; the API runs at
`http://localhost:4000/api`. The frontend defaults to that API URL. Set
`NEXT_PUBLIC_API_URL` in the frontend environment to the full API base URL,
including `/api`, if you use a different API origin. `FRONTEND_ORIGIN` in
`backend\.env` controls the allowed frontend
origin; multiple origins can be comma-separated.

## React Native mobile app

The Expo app in `mobile` targets iOS and Android and reuses the Savor API.
Install dependencies and start Expo:

```powershell
Set-Location mobile
npm install
npm start
```

Use Expo Go to open the QR code, or run `npm run android` / `npm run ios` to open
Expo in a configured emulator or simulator. To prebuild and run a native
development app, use `npx expo run:android` or `npx expo run:ios`; these commands
generate the native project from Expo configuration when needed. The app
includes the marketplace and variant pricing, demo checkout, customer order
tracking and receipt confirmation, AI meal-photo estimates and barcode lookup,
a vendor dashboard for store setup, menu items with size and portion pricing,
order metrics, order chat, WhatsApp contact, courier assignment and store
availability, and delivery agent order/location sharing. The customer flow also
includes an animated feature carousel, location-sorted open kitchens, order
cancellation before dispatch, and 1–5 star reviews after delivery.
The marketplace home page lets customers activate vendor access and continue
directly to the store setup form. The food scanner can take a photo or use the
photo library, explicitly checks whether food is visible, and returns a clear
not-food result rather than presenting nutrition estimates for unrelated images.
For recognized food, the AI estimates component names and portion weights. When
`USDA_FDC_API_KEY` is configured, the API matches each component against USDA
FoodData Central and scales nutrient values to the estimated grams; unmatched
foods retain clearly labeled AI estimates. The result shows meal totals and a
per-food calorie breakdown.

For an Android emulator, the API defaults to `http://10.0.2.2:4000/api`; for
the iOS simulator it defaults to `http://localhost:4000/api`. A physical phone
cannot use the computer's `localhost`: set `EXPO_PUBLIC_API_URL` to the API's
reachable LAN address or deployed HTTPS URL before starting Expo. Mobile
sessions are returned only to clients identifying as native and stored with
Expo SecureStore; the web app continues to use its HTTP-only session cookie.

The `/fitness-guide` page provides meal photo estimates and packaged-food
barcode lookups. Barcode data comes from Open Food Facts. To enable meal-photo
analysis, set `OPENAI_API_KEY` in `backend\.env`; optionally set
`OPENAI_VISION_MODEL` to choose a compatible vision model (defaults to
`gpt-4o-mini`). Keep this key server-side and never add it to a `NEXT_PUBLIC_`
variable. To use USDA nutrient data for photo scans, also set
`USDA_FDC_API_KEY` using a key from [USDA FoodData Central](https://fdc.nal.usda.gov/api-guide/).
Both keys belong only in the backend environment. Barcode lookups continue to
use Open Food Facts. Vision-based food identification and portion weights are
estimates; nutrition results are not medical advice.
`backend\.env.example` is a template and is not loaded by the API. After
changing `backend\.env` or deployment secrets, restart the API process.
If photo analysis returns HTTP 429, check the OpenAI project's billing,
available credits, and rate limits; exhausted quota cannot be fixed by retrying.

Run only one API process on a given port. If startup reports that the port is
already in use, reuse the running API or stop the other process before starting
another one. You can set `PORT` in `backend\.env` to use another available
port; if you do, point `NEXT_PUBLIC_API_URL` at that port as well. Open store
listings include vendors' optional WhatsApp number and up to two recent reviews
alongside the total review count.

## Accounts and storefronts

- `/account` creates and signs in customer accounts.
- `/vendor` creates a customer account or signs in, then lets the signed-in
  customer activate vendor access before creating their store.
- `/vendor/dashboard` is the dedicated vendor workspace for store details,
  inventory, sales summaries, and live order preparation updates.
- `/delivery` is the delivery-agent workspace for assigned orders and optional
  live location sharing while an order is out for delivery.
- Open vendor stores and their products appear in the public marketplace.
  Customers can share browser location to sort open stores by distance; vendors
  can add or update store coordinates from store setup or the dashboard.
  Closed stores are removed from listings and the marketplace refreshes store
  availability every 20 seconds; items left in a bag from a closed store are
  marked unavailable.
- Passwords are hashed with bcrypt. Sessions use short-lived JWTs in HTTP-only
  cookies; the API enforces role access for vendor store management.

Public registration creates customer accounts only. A signed-in customer can
activate vendor access with `POST /api/auth/become-vendor`; the endpoint changes
the account role and refreshes its session cookie. A production marketplace
should add vendor identity/business verification and an administrative review
workflow before allowing stores to take orders.

A customer can instead activate delivery-agent access with
`POST /api/auth/become-delivery-agent`. Vendors can assign an active delivery
agent to orders once they are ready. Couriers explicitly start browser location
sharing from `/delivery`; sharing stops when they turn it off or leave the page.
Customers see the courier's last reported coordinates privately in the order
details while the order is out
for delivery and can confirm receipt from `/account`, which marks the order
delivered and sends a live update to the vendor dashboard. Location sharing
requires browser permission and a secure context (HTTPS, or localhost).

Web checkout supports hosted Paystack and Flutterwave payments. Configure
`PAYSTACK_SECRET_KEY` and/or `FLUTTERWAVE_SECRET_KEY` in `backend\.env`;
Flutterwave also requires `FLUTTERWAVE_WEBHOOK_SECRET_HASH`. Set
`PUBLIC_FRONTEND_URL` to the public frontend origin when it is not
`http://localhost:3000`. Add these webhook URLs in the provider dashboards:
`https://<api-origin>/api/payments/webhooks/paystack` and
`https://<api-origin>/api/payments/webhooks/flutterwave`. The API creates orders
only after server-side transaction verification, and rejects carts containing
more than one currency. Keep all provider credentials in the backend
environment.

The Expo app still uses the legacy demo checkout and must be updated to use the
payment endpoints before production use. Direct demo order placement is
disabled when the API runs with `NODE_ENV=production`.

## API routes

- `POST /api/auth/register` — create an unverified customer account and email a
  six-digit verification code.
- `POST /api/auth/verify-email` — verify an email with its six-digit code.
- `POST /api/auth/resend-verification` — send another verification code.
- `POST /api/auth/login` — start a session.
- `POST /api/auth/logout` — clear the session cookie.
- `GET /api/auth/me` — return the signed-in account.
- `POST /api/auth/become-vendor` — promote the signed-in customer account to a
  vendor account.
- `POST /api/auth/become-delivery-agent` — promote the signed-in customer
  account to a delivery-agent account.
- `GET /api/stores` — list open stores and their menu items. Optional
  `latitude` and `longitude` query parameters sort located stores nearest-first
  and include each store's distance in miles.
- `POST /api/stores` — create the signed-in vendor's store.
- `GET /api/stores/me` — view the signed-in vendor's store.
- `PATCH /api/stores/me/location` — update the signed-in vendor's map
  coordinates.
- `PATCH /api/stores/me/contact` — add or remove a WhatsApp contact number in
  international format for the vendor's store.
- `POST /api/stores/me/status?open=true|false` — open or pause a store.
- `POST /api/stores/me/products` — add a menu item.
- `PATCH /api/stores/me/products/:productId` — edit a menu item owned by the
  signed-in vendor. Menu items can include up to 20 `variants`, each with a
  vendor-defined `name` (such as `Half chicken` or `500 g`) and `price`.
- `POST /api/stores/me/products/image` — upload a JPEG, PNG, or WebP menu image
  up to 5 MB; returns an image path for use when creating or editing a menu item.
- `DELETE /api/stores/me/products/:productId` — remove a menu item owned by
  the signed-in vendor.
- `GET /api/payments/providers` — report which payment providers are configured.
- `POST /api/payments/checkout` — initialize a hosted payment for a customer's
  cart using current server-side menu prices.
- `POST /api/payments/verify` — verify a provider transaction and create orders
  after successful payment.
- `POST /api/payments/webhooks/paystack` and
  `POST /api/payments/webhooks/flutterwave` — receive provider payment events.
- `POST /api/orders` — legacy demo order route for development only; disabled
  when the API runs with `NODE_ENV=production`.
- `GET /api/orders/customer` — list the signed-in customer's latest orders.
- `GET /api/orders/customer/events` — receive live order status updates for the
  signed-in customer.
- `POST /api/orders/:orderId/confirm-delivery` — confirm receipt of the
  customer's own order when it is out for delivery; marks it delivered and
  notifies the vendor.
- `POST /api/orders/:orderId/cancel` — cancel the customer's own order before
  it is out for delivery; notifies the vendor and any assigned courier.
- `GET /api/orders/vendor/delivery-agents` — list delivery agents for the
  signed-in vendor.
- `PATCH /api/orders/vendor/:orderId/delivery-agent` — assign an agent to a
  ready or out-for-delivery order, or send `{ "agentId": null }` to unassign.
- `GET /api/orders/delivery-agent` — list the signed-in agent's assigned
  deliveries.
- `GET /api/orders/delivery-agent/events` — receive live events for assigned
  deliveries.
- `PATCH /api/orders/delivery-agent/location` — update the signed-in agent's
  latitude and longitude; coordinates are shown to an order's customer only
  while that order is out for delivery.
- `POST /api/orders/:orderId/review` — submit one 1–5 star review for a
  delivered order.
- `GET /api/stores/:storeId/reviews` — read a store's recent customer reviews.
- `POST /api/nutrition/photo` — identify food and estimate meal calories and
  nutrients from a JPEG, PNG, or WebP photo (up to 5 MB; requires
  `OPENAI_API_KEY`). When `USDA_FDC_API_KEY` is configured, recognized foods
  are matched to USDA FoodData Central and per-100 g nutrients are scaled to
  the AI-estimated portion weights. Responses include `isFood`, meal totals,
  and per-food calorie breakdowns; unrelated images return no nutrition values.
- `GET /api/nutrition/barcode/:code` — look up packaged-food nutrition using an
  8–14 digit barcode from Open Food Facts.
- `GET /api/orders/:orderId/messages` — read messages between the customer and
  vendor for an order.
- `POST /api/orders/:orderId/messages` — send a message in an order
  conversation.
- `POST /api/orders/:orderId/messages/read` — mark received order messages as
  read for the signed-in participant.
- `POST /api/orders/:orderId/messages/typing` — publish typing state to the
  other order participant.
- `GET /api/orders/:orderId/messages/events` — receive live chat messages for
  an order, including typing indicators. Customer and vendor order event streams
  also announce incoming messages so unread counts refresh live.
- `GET /api/orders/vendor` — list the signed-in vendor's orders.
- `GET /api/orders/vendor/events` — receive `order.updated` server-sent events
  for incoming orders and status changes.
- `PATCH /api/orders/vendor/:orderId/status` — advance or cancel an order.

Order statuses move through `PENDING`, `CONFIRMED`, `PREPARING`, `READY`,
`OUT_FOR_DELIVERY`, and `DELIVERED`. Vendors and customers can cancel an order
before it is out for delivery. Only the customer can confirm receipt and move an
out-for-delivery order to `DELIVERED`. The dashboard listens for live events and
refreshes every 15 seconds as a fallback. Live events are process-local, so multi-instance
deployments should use a shared pub/sub system. Order chat messages and reviews
are stored in the database; live chat events are process-local, so multi-instance
deployments should also use shared pub/sub for immediate chat delivery.

Vendors may save an optional WhatsApp number in international format
(for example, `+14155552671`) from the store dashboard. The number is used to
build a direct `wa.me` link for that store's order conversations.

Sessions are delivered in HTTP-only cookies. For production, use HTTPS, set a
strong unique `JWT_SECRET`, configure exact trusted frontend origins, and use a
shared rate-limit store if deploying multiple API instances. SQLite is suitable
for local development; use a managed production database and migrations for
deployment. Uploaded menu images are stored in `backend\uploads`; production
deployments should mount persistent storage at that path or replace local
uploads with a managed object-storage service.

## Deploy the API on Render

The Next.js frontend can stay on Vercel. Render should host the Nest API only.
Do **not** use `npm run build` / `npm run start` on Render — those start Next.js.

### Manual web service form

| Field | Value |
| --- | --- |
| Name | `winnyapp` (URL becomes `https://winnyapp.onrender.com`) |
| Language | Node |
| Branch | `main` |
| Region | Oregon |
| Root Directory | leave empty |
| Build Command | `npm install && npm run build:api && npm run db:push --workspace savor-api` |
| Start Command | `npm run start:render --workspace savor-api` |
| Plan | Starter ($7) — needed for a persistent disk |

### Required environment variables on Render

| Key | Value |
| --- | --- |
| `NODE_VERSION` | `20` |
| `NODE_ENV` | `production` |
| `PORT` | `10000` |
| `DATABASE_URL` | `file:/var/data/savor.db` |
| `JWT_SECRET` | random string, 32+ characters |
| `FRONTEND_ORIGIN` | your Vercel origin, e.g. `https://your-app.vercel.app` |
| `PUBLIC_FRONTEND_URL` | same as `FRONTEND_ORIGIN` |

Also add SMTP / payment / OpenAI keys when you need those features.

### Persistent disk

Add a disk mounted at `/var/data` (1 GB is enough) so SQLite survives redeploys.

### Wire Vercel to the API

In the Vercel project → Settings → Environment Variables:

```text
NEXT_PUBLIC_API_URL=https://winnyapp.onrender.com/api
```

Redeploy the Vercel frontend after setting it. `NEXT_PUBLIC_*` values are baked in at build time.

Or use the Blueprint in `render.yaml` (**New → Blueprint**) which creates the same API service.

Local production-style API start (after `npm run build:api`):

```powershell
npm run start:render --workspace savor-api
```
