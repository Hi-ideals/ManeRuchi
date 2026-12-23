# Mane Ruchi backend

Needs Node.js 22+ and PostgreSQL.

1. Copy `.env.example` to `.env` (skip if it exists) and fill in the database password and `JWT_ACCESS_SECRET`.
2. `npm install`
3. `npm run db:create` creates the main and test databases.
4. `npm run db:migrate` creates the tables. Run it again after every phase.
5. Fill in the `ADMIN_*` values, run `npm run admin:create`, then remove the password from `.env`.
6. `npm run dev` starts the API. Check `http://localhost:5000/api/v1/health`.

If somebody forgets their password: `npm run password:reset -- their@email.com`. It prints a new one to give them.

`npm test` runs against the `TEST_DB_NAME` database and wipes it.

## Live messages

Connect with `socket.io-client` and pass the access token: `io(API_URL, { auth: { token } })`.

| Event | Sent to | Data |
|---|---|---|
| `notification` | The person concerned | Same shape as an item of `GET /notifications` |
| `delivery:closed` | All delivery partners | `{ orderId }`. Remove this request from the list |

Everything is stored first, so reload the lists after reconnecting.

## Razorpay webhook

In the Razorpay dashboard add `https://YOUR_DOMAIN/api/v1/payments/webhook` with these events:
`payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`.
Razorpay cannot reach `localhost`. There, payments are confirmed by the verify request alone.

## Endpoints so far (`/api/v1`)

| Method | Path | Access |
|---|---|---|
| POST | `/auth/register`, `/auth/login` | Public, user accounts |
| POST | `/auth/delivery/register`, `/auth/delivery/login` | Public, delivery partners |
| POST | `/auth/admin/login` | Public, admins |
| POST | `/auth/refresh`, `/auth/logout` | Refresh cookie |
| GET | `/auth/me` | Logged in |
| POST | `/auth/change-password` | Logged in |
| GET | `/listings` | Public. Filters: `q`, `city`, `pincode`, `deliverTo`, `categoryId`, `minPricePaise`, `maxPricePaise`, `deliveryFrom`, `deliveryTo`, `sellerId`, `sort`, `page`, `pageSize` |
| GET | `/listings/:id`, `/sellers/:id` | Public |
| GET, PUT | `/sellers/me` | User. Saving a profile turns on Seller Mode |
| GET | `/sellers` | Public. Kitchens that have offered food, those with food on sale first. Filters: `q`, `deliverTo` |
| GET | `/sellers/:id/past-food` | Public. A kitchen's recent sold-out or closed food, with how many asked for it |
| GET | `/sellers/me/requests` | Seller. Their food that customers asked for again |
| PUT, DELETE | `/listings/:id/request` | Customer. Ask for sold-out food again, or take it back |
| GET | `/listings/sold-out` | Public. Recently sold-out food from every kitchen. Filter: `deliverTo` |
| GET | `/listings/requested` | Customer. The food they asked for |
| GET | `/sellers/me/overview` | Seller. Open orders per status, and what to cook per day |
| GET, POST | `/sellers/me/listings` | Seller |
| GET, PATCH, DELETE | `/sellers/me/listings/:id` | Seller. Only drafts can be deleted |
| POST | `/sellers/me/listings/:id/publish`, `.../close` | Seller |
| POST | `/sellers/me/listings/:id/images` | Seller. Form field `image`, up to 5 MB, 5 per listing |
| PUT | `/sellers/me/listings/:id/images/order` | Seller. The first photo is the cover |
| DELETE | `/sellers/me/listings/:id/images/:imageId` | Seller |
| GET, POST | `/addresses` | User |
| PUT, DELETE | `/addresses/:id` | User |
| POST | `/orders/quote` | User. Price before ordering |
| POST | `/orders` | User. Needs an `Idempotency-Key` header with a new UUID per checkout |
| GET | `/orders`, `/orders/:id` | User. The detail includes the status timeline |
| POST | `/orders/:id/cancel` | User. Unpaid orders only |
| GET | `/sellers/me/orders`, `/sellers/me/orders/:id` | Seller. Paid orders only |
| POST | `/sellers/me/orders/:id/handover` | Seller. Pickup orders: the customer's 4-digit `code` completes the order |
| PATCH | `/sellers/me/orders/:id/status` | Seller. `PREPARING`, then `READY` |
| POST | `/orders/:id/payment` | User. Returns the details to open Razorpay Checkout |
| POST | `/orders/:id/payment/verify` | User. Sends back `razorpayPaymentId` and `razorpaySignature` |
| POST | `/payments/webhook` | Razorpay, checked by signature |
| GET, PUT | `/payouts/account` | Seller or delivery partner. Saving needs `currentPassword` |
| GET | `/payouts/earnings`, `/payouts` | Seller or delivery partner. Amounts due, and transfers received |
| POST | `/admin/orders/:id/cancel` | Admin. Possible until delivery. Refunds a paid order in full |
| GET | `/admin/refunds` | Admin |
| POST | `/admin/refunds/:id/retry` | Admin |
| GET | `/admin/payouts/due` | Admin. Who is owed what, with account details |
| GET, POST | `/admin/payouts` | Admin. POST records a transfer already made |
| GET | `/delivery/me` | Delivery partner |
| PATCH | `/delivery/area` | Delivery partner. The PIN code they work in |
| PATCH | `/delivery/availability` | Approved delivery partner |
| GET | `/delivery/requests` | Approved delivery partner. Open requests in their area |
| GET | `/delivery/orders?view=active\|history`, `/delivery/orders/:id` | Approved delivery partner |
| POST | `/delivery/orders/:id/accept`, `.../pickup`, `.../deliver` | Approved delivery partner. `deliver` needs the customer's 4-digit `code` |
| GET | `/notifications`, `/notifications?unreadOnly=true` | Logged in |
| POST | `/notifications/:id/read`, `/notifications/read-all` | Logged in |
| GET, POST | `/complaints`, `/complaints/:id` | Anyone involved in a paid order |
| POST | `/complaints/:id/messages` | The person who complained |
| GET | `/admin/dashboard`, `/admin/reports?from=&to=` | Admin |
| GET, PUT | `/admin/settings` | Admin. `commissionBps` 1000 is 10% |
| GET | `/home` | Public. Categories with emoji and photo, and the banner photo |
| GET | `/admin/home` | Admin. Also shows hidden categories |
| PUT, DELETE | `/admin/home/hero-image` | Admin. One photo in the field `image` |
| POST | `/admin/home/categories` | Admin. `name`, `emoji`, `isActive` |
| PATCH, DELETE | `/admin/home/categories/:id` | Admin |
| PUT | `/admin/home/categories/order` | Admin. `ids` in the new order |
| PUT, DELETE | `/admin/home/categories/:id/image` | Admin. One photo in the field `image` |
| GET | `/admin/users`, `/admin/users/:id` | Admin. Filters: `q`, `role`, `status`, `sellersOnly` |
| GET | `/admin/listings` | Admin. Filters: `q`, `status`, `sellerId` |
| POST | `/admin/listings/:id/remove`, `.../restore` | Admin |
| GET | `/admin/orders`, `/admin/orders/:id` | Admin. Filters: `q`, `status`, `deliveryDate`, `unassigned`, `overdue` |
| POST | `/admin/orders/:id/assign`, `.../reopen`, `.../complete`, `.../refund` | Admin |
| GET | `/admin/payments` | Admin. Filters: `q`, `status` |
| GET | `/admin/complaints`, `/admin/complaints/:id` | Admin |
| POST | `/admin/complaints/:id/messages`, `.../resolve` | Admin |
| GET | `/admin/delivery-partners` | Admin. Filters: `q`, `status`, `online` |
| PATCH | `/admin/delivery-partners/:id/review` | Admin |
| PATCH | `/admin/users/:id/status` | Admin |

Send the access token as `Authorization: Bearer <token>`. Prices are in paise (₹80 is `8000`).
