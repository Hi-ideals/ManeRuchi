# Mane Ruchi frontend

React, Vite and Tailwind CSS, in JavaScript. Phones get an app with bottom tabs that can be installed (PWA). Larger screens (768 px and up) get a website. Both use the same pages.

## Run it

Start the backend first (port 5000), then:

```bash
npm install
npm run dev
```

Open http://localhost:5173. Vite passes `/api`, `/uploads` and `/socket.io` on to the backend. To use another backend address, copy `.env.example` to `.env.local` and change `API_TARGET`.

The service worker (install and offline use) only exists in the production build:

```bash
npm run build
npm run preview
```

Open http://localhost:4173. On a real phone, installing needs HTTPS.

## Where things are

| Folder | Contents |
|---|---|
| `src/api` | Requests, session refresh, and the queries pages use |
| `src/components` | Shared parts: buttons, fields, sheets, food cards |
| `src/context` | Who is logged in |
| `src/hooks` | Forms, sheets, phone or desktop, install prompt |
| `src/layouts` | App tabs, website header and footer, login layout, logo |
| `src/pages` | One file per page |
| `src/App.jsx` | All routes and who may open them |
| `src/index.css` | Colours, fonts, ripple, sheets and screen changes |

## Rules

- The access token is kept in memory only. Only the user's id, name and role are stored on the device.
- The service worker saves photos and public food pages. Never add orders or account data to it.
- Private data uses query keys that start with `mine`, so that logging out removes all of it and a live message refreshes all of it.
- Seller Mode is every page under `/seller`. The address decides which tabs are shown.
- Delivery partners (`/delivery`) and admins (`/admin`) have their own areas. Pages they share with customers, such as help and notifications, get their addresses from `useArea()`.
- Admin lists use `AdminList`, which is a table on desktop and cards on phones.
- Payment opens Razorpay's own window (`src/api/razorpay.js`). Card details never touch this app, and only the backend decides that an order is paid.
- Open a sheet with `useSheet`, so the Android Back button closes it.
- All colours are in `src/index.css` and come from the logo: `wood`, `gold`, `clay`, and `leaf` only for vegetarian and delivery.
- The admin manages the banner photo and the food categories at `/admin/home-page`. A category shows its emoji, and the banner its drawing, until there is a photo.
- All food is vegetarian, so there is no food type filter.
