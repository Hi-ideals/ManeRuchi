# Mane Ruchi: Architecture

## 1. System overview

```mermaid
flowchart TD
  subgraph Clients["React + Vite (frontend/)"]
    U[User: customer and seller modes]
    D[Delivery dashboard]
    A[Admin dashboard]
  end
  Clients -- "REST /api/v1 (JWT)" --> API[Express API - backend/]
  Clients <-- "Socket.IO events" --> API
  API --> PG[(PostgreSQL)]
  API --> FS[/VPS disk: uploaded images/]
  API <--> RZP[Razorpay orders, refunds]
  RZP -- "signed webhook" --> API
```

On the VPS, Nginx terminates HTTPS, serves the built frontend and uploaded images, and proxies `/api` and `/socket.io` to Node.

## 2. Key decisions

| Topic | Decision |
|---|---|
| Language | JavaScript (ES modules) only |
| Database access | `pg` with parameterised SQL and plain SQL migrations |
| Money | Integer **paise** everywhere. Never floating point |
| Time | `TIMESTAMPTZ` stored in UTC, displayed in `Asia/Kolkata` |
| Accounts | One `users` table. Role is `USER`, `DELIVERY` or `ADMIN` |
| Customer and seller | Not roles. Both are modes of one `USER` account |
| Sessions | 15-minute access JWT, plus a rotating refresh token in an httpOnly cookie (stored hashed) |
| Food | Vegetarian only. The backend refuses egg and non-veg listings |
| Getting the food | The seller offers delivery, pickup from the kitchen, or both. Pickup has no delivery charge, never reaches delivery partners, and the kitchen address is shown only after payment. The customer's 4-digit code completes either way |
| Order shape | One order is for one listing with a quantity, as in the flow diagram |
| Images | Validated, re-encoded and stored on the VPS disk. The database stores only file names |
| Phone and desktop | One React app. Below 768 px it looks like an Android app and can be installed (PWA), above that it is a website |
| Offline | Only photos and public food pages are saved on the device. Never orders or account data |

## 3. Rules that protect money and stock

1. **Price:** the backend calculates the total. The client also sends the total it showed, only so that a price change is reported instead of charged.
2. **Overselling:** stock is reserved with one conditional `UPDATE ... WHERE quantity_available >= $qty` in the order transaction. A database `CHECK` is the last line of defence.
3. **Unpaid orders:** the reservation lapses after a configurable time and the stock returns. A payment that arrives after that is refunded.
4. **Duplicate orders:** checkout sends an idempotency key that is unique per customer.
5. **Payment:** an order becomes paid only after a Razorpay signature check or a signed webhook. Both use the same idempotent function.
6. **Delivery:** the request is broadcast only after the paid transaction commits.
7. **One delivery partner:** `UPDATE ... WHERE partner_id IS NULL` lets exactly one acceptance win. Others receive `409`.
8. **No partner cancellation:** after accepting, only an admin can reassign. Every change is kept in history.
9. **Delivery code:** the customer's 4-digit code completes a delivery. After 5 wrong tries only an admin can complete it.

## 4. Order status

```mermaid
stateDiagram-v2
  [*] --> PENDING_PAYMENT
  PENDING_PAYMENT --> PAID: verified payment
  PENDING_PAYMENT --> EXPIRED: not paid in time
  PENDING_PAYMENT --> CANCELLED: customer
  PAID --> PREPARING: seller starts
  PREPARING --> READY: seller finishes
  READY --> OUT_FOR_DELIVERY: partner picks up
  READY --> DELIVERED: customer collects a pickup with the code
  OUT_FOR_DELIVERY --> DELIVERED: customer's 4-digit code
  PAID --> CANCELLED: admin, with refund
  PREPARING --> CANCELLED: admin, with refund
  READY --> CANCELLED: admin, with refund
  OUT_FOR_DELIVERY --> CANCELLED: admin, with refund
  DELIVERED --> [*]
```

Partner assignment is tracked separately in `deliveries`, because a partner may accept days before the food is prepared.

## 5. Folder structure

```text
Mane_Ruchi/
  docs/
  backend/
    migrations/            numbered SQL files
    scripts/               create database, migrate, create admin
    src/
      config/              environment, database pool
      middleware/          auth, validation, rate limits, errors
      modules/<name>/      routes, controller, service, schemas
      utils/
      app.js               Express app
      server.js            HTTP start and shutdown
    tests/
    uploads/               Phase 2, not in git
  frontend/                see frontend/README.md
    src/
      api/  components/  context/  hooks/  layouts/  pages/  utils/
      App.jsx              all routes
```

A request goes `routes -> validation -> controller -> service -> database`. Business rules live in services.

## 6. API modules (`/api/v1`)

| Module | Main endpoints | Phase |
|---|---|---|
| `auth` | register, login (one per role), refresh, logout, me, change password | 1 |
| `delivery` | profile, availability | 1 |
| `admin` | delivery partner approval, block or unblock accounts | 1 |
| `sellers` | seller profile, public seller page | 2 |
| `listings` | browse, search, detail, create, edit, publish, close, images | 2 |
| `addresses` | customer addresses | 3 |
| `orders` | quote, place, history, tracking, seller status updates | 3 |
| `payments` | start, verify, webhook, refunds | 4 |
| `payouts` | account details, earnings, manual payouts | 4 |
| `delivery` | open requests, accept, pick up, deliver, history | 5 |
| `notifications` | list, mark read, Socket.IO events | 5 |
| `admin` | dashboard, users, listings, orders, payments, reassignment, settings, reports | 6 |
| `complaints` | raise, reply, resolve | 6 |

Success responses are `{ "data": ... }`. Errors are `{ "error": { "code", "message", "details?" } }`.

## 7. Frontend pages

| Area | Pages |
|---|---|
| Public | Home, Browse, Food detail, Seller, Login, Register |
| Customer mode | Checkout, My orders, Order tracking (also shows the payment result), Addresses, Account, Notifications, Help |
| Seller mode (`/seller`) | Overview with what to cook, My food, Add or edit food, Orders, Earnings, Payout account, Kitchen details |
| Delivery (`/delivery`) | Login, Register, Awaiting approval, Requests, My deliveries, Delivery with code entry, Earnings, Payout account, Account, Notifications, Help |
| Admin (`/admin`) | Login, Dashboard, Orders, Delivery partners, People, Food, Payouts, Payments, Refunds, Complaints, Reports, Home page photos, Settings |

The user header holds the Customer/Seller switch. Delivery and Admin have their own layouts and route guards.

## 8. Commission and payouts

- The platform keeps **10% of the food total**. The rate is a setting, and each order keeps the rate it was placed with.
- The delivery partner receives the **whole delivery charge**.
- Both amounts become due when the order is delivered.
- Payouts are manual. Sellers and delivery partners save bank or UPI details, the admin sees who is owed what, transfers the money outside the platform, and records the transaction number. Each earning can be paid only once.
- Cancelling a paid order refunds the customer in full, so nothing becomes due.
- A delivered order can be refunded once, in full or in part. The admin can take some of it from the seller's earning while that is still unpaid.
