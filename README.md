# Baybay: Beach Resort Cottage Reservation System

Cottage and room bookings for a Lingayen beach resort, with live availability, holiday-aware prices, test-mode down payments, and no double bookings.

**Live system:** https://baybay-production.up.railway.app · **Architecture:** [`/architecture`](https://baybay-production.up.railway.app/architecture) ([docs/architecture.html](docs/architecture.html)) · **AI slop vs. engineered:** [`/compare`](https://baybay-production.up.railway.app/compare)

![Node.js 22+](https://img.shields.io/badge/node-%3E%3D22-2b7448) ![Express 5](https://img.shields.io/badge/express-5-0e6b6a) ![Tests: 215 passing](https://img.shields.io/badge/tests-215%20passing-2b7448) ![Payments: test mode](https://img.shields.io/badge/payments-test%20mode-8f5d0c)

ELEC3 Case Study **CS-22** · Group 13 · BSIT IV, Pangasinan State University · SY 2026-2027

---

## 2. Problem statement, objectives and intended users

**Problem.** Resorts along Lingayen beach take cottage bookings through chat messages. Requests get buried, two groups are promised the same cottage for the same Saturday, and nobody can tell at a glance what is free, what was paid, or how full the resort was last month. The problem is worst on weekends and holidays, exactly when the resort earns most.

**Objectives**

1. Make it impossible to book one cottage or room twice for the same date, even when two people press "Book" at the same moment.
2. Show guests live availability and the exact price per day or night (base rate, or the holiday rate) before they commit.
3. Confirm bookings with a 30% down payment, paid online (test mode) or at the front desk, and track every peso until check-out.
4. Give the front desk one screen for today's arrivals, departures and in-house guests.
5. Give the owner occupancy and income reports with a CSV export.

**Intended users**

| Role                 | What they do                                                                                                                  |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Guest**            | Searches dates, books a cottage or room, pays the down payment online, changes dates on an unpaid booking, cancels, deletes.  |
| **Front desk staff** | Sees today's board, searches bookings, records cash/GCash/bank payments, confirms, checks guests in and out, marks no-shows.  |
| **Resort owner**     | Everything staff can do, plus occupancy and income reports, CSV export, the cottage and room catalog, and account management. |

**Assumptions the case left open.** The case card names the features but not these numbers, so we chose realistic values. Each is one setting in the file shown, for a resort to change.

| Value                                                                                  | Where it is set                                              |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Down payment = 30% of the total                                                        | `src/services/pricing.js` → `PRICING_RULES.downPaymentRate`  |
| Holiday rate = base rate +30% (the case names holiday rates; holidays from Nager.Date) | `src/services/pricing.js` → `PRICING_RULES.holidaySurcharge` |
| Cottages: day use 8:00 AM–5:00 PM; rooms: check-in 2:00 PM, check-out 12:00 noon       | `public/js/ui.js` → `STAY`                                   |
| One booking: at most 14 days or nights, up to 365 days ahead                           | `src/services/pricing.js` → `STAY_LIMITS`                    |
| Unpaid bookings free their dates after 24 hours                                        | `src/services/bookingRules.js` → `UNPAID_HOLD_HOURS`         |
| Sample cottages and rooms with their rates                                             | `src/db/seed-data.js`                                        |
| Log-in limit: 10 failed tries per 15 minutes per network                               | `src/middleware/rateLimits.js`                               |

## 3. Features

| Feature                                                                                                                                                                  | Screenshot                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| **Search by date.** Every cottage and room that fits the group, priced for the exact dates and marked free or booked, plus a 7-day beach forecast.                       | ![Home: search results](docs/screenshots/home.png)          |
| **Unit page.** Two-month availability calendar (click a free day to choose it), day-by-day (cottage) or night-by-night (room) price with holiday tags, 30% down payment. | ![Unit page with quote](docs/screenshots/unit.png)          |
| **Booking page.** Status, payments, full history; pay online, change dates (while unpaid), cancel, delete.                                                               | ![Booking after payment](docs/screenshots/booking-paid.png) |
| **Validation everywhere.** Each wrong field is named, on the page and in the API.                                                                                        | ![Sign-up validation](docs/screenshots/validation.png)      |
| **Front desk.** Arrivals, check-outs and in-house guests for today; searchable, filterable list of all bookings.                                                         | ![Front desk](docs/screenshots/front-desk.png)              |
| **Owner reports.** Occupancy (overall and per date) and income received, CSV export, light and dark mode.                                                                | ![Owner reports](docs/screenshots/owner-reports.png)        |
| **Architecture and Compare pages,** inside the app.                                                                                                                      | ![Architecture page](docs/screenshots/architecture.png)     |

**Cottages vs. rooms: how a stay is counted**

|             | Cottage                                                  | Room                                                                       |
| ----------- | -------------------------------------------------------- | -------------------------------------------------------------------------- |
| What it is  | Open-air beach shed (nipa hut, cabana, gazebo, pavilion) | Air-conditioned room with a bed and bath                                   |
| Use         | **Day use only**, 8:00 AM – 5:00 PM. No overnight stays. | **Overnight**: check-in from 2:00 PM, check-out by 12:00 noon the next day |
| Priced      | Per day                                                  | Per night                                                                  |
| Guest picks | A date and how many days in a row (1 = that day only)    | Check-in and check-out dates                                               |
| Leaves      | 5:00 PM on the last day                                  | 12:00 noon on the check-out date                                           |

Neither is billed by the hour. Like most Lingayen resorts, a cottage is rented for the whole day (a "day tour"), and a room for the usual hotel night. Both are stored the same way, as a block of dates from `check_in` up to but not including `check_out`, so one double-booking guard and one pricing rule serve both: a cottage on Saturday the 12th alone is stored as 12 → 13 (1 day), a room for Saturday night as 12 → 13 (1 night). The `nights` column holds days for a cottage and nights for a room. The wording and inputs for each kind come from one place, `STAY` in [`public/js/ui.js`](public/js/ui.js). The front desk lists a cottage under "Checking out today" on its last day of use.

Other details: every password box has a show/hide (eye) button; unpaid bookings hold their dates for 24 hours, then free them automatically; staff can't check a guest out until the balance is zero; every page works on a phone; payment status is confirmed with the provider, never taken from the browser.

## 4. Tech stack

| Layer              | Choice                                                                                                                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Language / runtime | JavaScript (ES Modules), **Node.js 22+** (developed on Node 24)                                                                                                                                        |
| Framework          | **Express 5**                                                                                                                                                                                          |
| Database           | **SQLite** through `@libsql/client` (asynchronous driver); a file on a Railway volume in production, in-memory for tests                                                                               |
| Frontend           | Plain HTML, CSS and ES-module JavaScript (no framework); self-hosted fonts Archivo (headings) and Atkinson Hyperlegible Next (text, designed for low-vision readability), via `@fontsource-variable/*` |
| npm packages       | `express`, `helmet`, `express-rate-limit`, `bcryptjs`, `@libsql/client`, `@fontsource-variable/archivo`, `@fontsource-variable/atkinson-hyperlegible-next`; dev: `prettier`                            |
| Testing            | Node.js built-in test runner (`node:test`, `node:assert`), `mock.method()` for external APIs                                                                                                           |
| External services  | Nager.Date (holidays), Open-Meteo (weather), Xendit (payments, test mode)                                                                                                                              |
| Hosting            | **Railway** (web service + persistent volume), source on GitHub                                                                                                                                        |

## 5. System architecture

Full page: [`docs/architecture.html`](docs/architecture.html), also served at **`/architecture`** in the running system (light and dark mode, works on a phone).

```
Users: Guest · Front desk · Owner
   │  HTTPS
Railway web service (npm start) ── Railway volume /data (SQLite file)
   │  HTML/CSS/JS · JSON
Frontend: /  /unit  /booking  /bookings  /desk  /owner  /compare  /architecture
   │  fetch() · JSON · httpOnly session cookie
Express 5: helmet → requestLogger → express.json → sanitizeBody → static → loadUser
           → [rate limit · requireAuth/requireRole · validate] → controller → service
           → notFound → errorHandler
   │  SQL (@libsql/client, async, parameterized)
SQLite: users · sessions · units · bookings · payments · audit_logs
   │  HTTPS · JSON (server-side only, 5 s timeout, cached)
Nager.Date (holidays) · Open-Meteo (weather) · Xendit (test-mode payments)
```

Code layout:

```
src/
  server.js              start-up: open DB (with retries), seed if empty, listen on PORT
  app.js                 Express app: middleware order, static files, routes
  config.js              environment settings with safe defaults
  routes/                one file per resource; declares validation and roles
  controllers/           HTTP in, JSON out
  services/              business logic: bookings, availability, pricing, rules, payments, reports, APIs
  middleware/            auth, validate, sanitize, request logger, rate limit, error handler
  db/                    client, schema, seed script and seed data
  utils/                 dates, money, validators, codes (crypto), cookies, HttpError
public/                  pages, CSS design system, browser JS
test/                    node:test suites (*.test.js)
testing/                 test helpers and the shared booking contract (not run directly)
ai-slop/                 the unreviewed AI version, for the comparison (never deployed)
docs/                    architecture page, screenshots, saved test results
```

## 6. Course topics map

Every topic appears in working code that the system actually runs.

| Syllabus topic                                                                            | Where (file → function)                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JS fundamentals (variables, operators, conditionals, loops, arrays, objects)              | `src/services/reportService.js` → `getSummary()` (for…of loops, Map, arithmetic for occupancy and income) · `src/services/pricing.js` → `validateStayDates()` (conditionals) · `src/services/bookingRules.js` → `TRANSITIONS` (object of arrays)                                                                                                                                                                                                   |
| Functions and methods (parameters, returns, arrow functions, string/array/object methods) | `src/services/pricing.js` → `quoteStay()` (`map`, `reduce`) · `src/services/reportService.js` → `getSummary()` (`filter`, `sort`, `slice`, `Object.entries`, `Object.fromEntries`) · `src/utils/validators.js` → `normalizePhone()` (`replace`) · `src/utils/codes.js` → `bookingReference()` (`replaceAll`)                                                                                                                                       |
| Callback functions                                                                        | Array callbacks throughout (e.g. `quoteStay()` `map`) · **EventEmitter listener:** `src/services/events.js` → `bookingEvents.on('booking.status_changed', …)` · **Node callback API:** `src/services/events.js` → `appendFile(LOG_FILE, line, (error) => …)` and `src/controllers/infoController.js` → `readFile(…, (error, text) => …)` · `src/middleware/requestLogger.js` → `res.on('finish', …)`                                               |
| Synchronous vs. asynchronous, blocking vs. non-blocking                                   | **Async:** every database call (`src/db/client.js` → `all/get/run`, async driver), `bcrypt.hash()`/`compare()` in `src/services/userService.js` (not `hashSync`), the write-stream logger. **Sync helper:** `src/utils/dates.js` (pure date arithmetic, nothing to wait for). The only sync file call (`mkdirSync` in `createRequestLogger()`) runs once at start-up, never inside a request.                                                      |
| Promises: `.then/.catch/.finally` and async/await                                         | **Chain:** `src/services/weather.js` → `getBeachForecast()` (`.then().then().catch().finally()`). **async/await:** everywhere else, e.g. `src/services/bookingService.js` → `createBooking()`. **Promise.all:** `src/controllers/bookingsController.js` → `show()`, `src/services/reportService.js` → `getToday()`                                                                                                                                 |
| Error handling (throw, try…catch…finally, async errors)                                   | `src/utils/httpError.js` → `HttpError` · `throw` in `src/services/bookingRules.js` → `assertCanTransition()` · try/catch in `src/services/holidays.js` → `fetchPhHolidays()` and `src/services/paymentService.js` → `startOnlinePayment()` · try…finally in `public/js/ui.js` → `withBusy()` · async errors reach `src/middleware/errorHandler.js` → `errorHandler()` (one JSON shape)                                                             |
| Modules (ES Modules, CommonJS awareness)                                                  | `"type": "module"` in `package.json`; `import`/`export` in every file under `src/` and `public/js/`. **CommonJS contrast:** `ai-slop/server.js` uses `require()` with its own `package.json` (no `"type": "module"`)                                                                                                                                                                                                                               |
| npm and package.json                                                                      | `package.json`: dependencies, devDependencies (`prettier`), scripts `prestart`, `start`, `dev`, `test`, `test:slop`, `seed`, `format`                                                                                                                                                                                                                                                                                                              |
| Built-in modules                                                                          | `fs` (`src/services/reportService.js` → `exportBookingsCsv()`, `src/services/events.js`, `src/middleware/requestLogger.js`) · `path` (throughout) · `crypto` (`src/utils/codes.js` → `randomInt`, `randomBytes`, `createHash`, `timingSafeEqual`) · `events` (`src/services/events.js`) · `url` (`src/db/seed.js` → `pathToFileURL`) · `timers/promises` (`src/server.js` → `openWithRetry()`) · `child_process` (`ai-slop/slop-contract.spec.js`) |
| Web server, HTTP methods, REST, JSON                                                      | `src/app.js` → `createApp()`; `src/routes/*.js` (GET, POST, PUT, PATCH, DELETE under `/api`). See section 6.                                                                                                                                                                                                                                                                                                                                       |
| Middleware (built-in, custom, third-party, error-handling)                                | **Built-in:** `express.json()`, `express.static()` in `src/app.js`. **Custom:** `requestLogger`, `sanitizeBody`, `loadUser`, `requireAuth`, `requireRole`, `validate`. **Third-party:** `helmet` (src/app.js), `express-rate-limit` (`src/middleware/rateLimits.js`). **Error-handling:** `src/middleware/errorHandler.js` → `errorHandler(err, req, res, next)`                                                                                   |
| Git and GitHub                                                                            | This repository: feature branches, pull requests and reviews (section 15).                                                                                                                                                                                                                                                                                                                                                                         |

## 7. RESTful API

All endpoints are under `/api`, take and return JSON, and report errors as `{ "error": "message" }` (validation errors also list each field in `"fields"`). Status codes: 200 OK, 201 Created, 204 No Content, 400 invalid input, 401 not logged in, 403 wrong role, 404 not found, 409 conflict (double booking, wrong status), 429 too many failed log-ins, 502/503 an outside service failed, 500 bug.

| Method | Path                           | Description                                                            | Request body / query                                                            | Sample response                                                                                                  | Role                              |
| ------ | ------------------------------ | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| POST   | `/api/auth/register`           | Create a guest account and log in                                      | `{ name, email, phone, password }`                                              | `201 { "user": { "id": 67, "role": "guest", … } }`                                                               | Public                            |
| POST   | `/api/auth/login`              | Log in (sets httpOnly cookie)                                          | `{ email, password }`                                                           | `200 { "user": { … } }` · `401 { "error": "Email or password is incorrect." }`                                   | Public                            |
| POST   | `/api/auth/logout`             | End the session                                                        | none                                                                            | `204`                                                                                                            | Any                               |
| GET    | `/api/auth/me`                 | Who is logged in                                                       | none                                                                            | `200 { "user": { … } }` or `{ "user": null }`                                                                    | Public                            |
| GET    | `/api/units`                   | Active cottages and rooms                                              | `?kind=cottage&guests=6`                                                        | `200 { "units": [ { "id": 1, "code": "C-01", "baseRate": 800, … } ] }`                                           | Public                            |
| GET    | `/api/units/search`            | Units that fit, priced and marked free/booked                          | `?checkIn&checkOut&guests&kind`                                                 | `200 { "results": [ { "unit": {…}, "available": true, "total": 2880 } ], "holidayNights": [...] }`               | Public                            |
| GET    | `/api/units/quote`             | Price one stay night by night                                          | `?unitId&checkIn&checkOut&guests`                                               | `200 { "quote": { "breakdown": [...], "total": 10640, "downPayment": 3192, "available": true } }`                | Public                            |
| GET    | `/api/units/:id`               | One unit                                                               | none                                                                            | `200 { "unit": {…} }` · `404`                                                                                    | Public                            |
| GET    | `/api/units/:id/availability`  | Taken date ranges (no guest details)                                   | `?from&to`                                                                      | `200 { "booked": [ { "checkIn": "2026-12-24", "checkOut": "2026-12-26" } ] }`                                    | Public                            |
| POST   | `/api/units`                   | Add a unit                                                             | `{ code, name, kind, capacity, baseRate, description?, amenities?, isActive? }` | `201 { "unit": {…} }` · `409` duplicate code                                                                     | Owner                             |
| PUT    | `/api/units/:id`               | Edit a unit                                                            | same as POST                                                                    | `200 { "unit": {…} }`                                                                                            | Owner                             |
| DELETE | `/api/units/:id`               | Delete a never-booked unit                                             | none                                                                            | `204` · `409` has bookings (deactivate instead)                                                                  | Owner                             |
| GET    | `/api/bookings`                | List (guests: own only)                                                | `?status&q&from&to&unitId&limit&offset`                                         | `200 { "bookings": [...], "total": 150 }`                                                                        | Logged in                         |
| GET    | `/api/bookings/:id`            | One booking with payments and history                                  | none                                                                            | `200 { "booking": {…}, "payments": [...], "history": [...] }` · `404`                                            | Owner of booking, staff, owner    |
| POST   | `/api/bookings`                | Book (price is computed by the server)                                 | `{ unitId, checkIn, checkOut, guests, notes?, guestId? (staff) }`               | `201 { "booking": { "reference": "BB-20261224-7K3Q", "status": "pending", … } }` · `409` dates taken             | Logged in                         |
| PUT    | `/api/bookings/:id`            | Change dates (unpaid only), guests, notes                              | `{ checkIn?, checkOut?, guests?, notes? }`                                      | `200 { "booking": {…} }` · `409`                                                                                 | Owner of booking, staff, owner    |
| PATCH  | `/api/bookings/:id/status`     | Confirm, check in, check out, cancel, no-show                          | `{ status, reason? }`                                                           | `200 { "booking": {…} }` · `409 { "error": "Collect the remaining balance of ₱4,550 before check-out." }`        | Guest (cancel only), staff, owner |
| DELETE | `/api/bookings/:id`            | Delete an unpaid booking                                               | none                                                                            | `204` · `409` has payments                                                                                       | Owner of booking, owner           |
| GET    | `/api/bookings/:id/payments`   | Payments for one booking                                               | none                                                                            | `200 { "payments": [...] }`                                                                                      | Owner of booking, staff, owner    |
| POST   | `/api/bookings/:id/payments`   | Record a desk payment                                                  | `{ amount, method: cash/gcash/bank_transfer, referenceNo? }`                    | `201 { "payment": {…} }` · `400` more than owed                                                                  | Staff, owner                      |
| POST   | `/api/bookings/:id/checkout`   | Start online payment for the amount due                                | none                                                                            | `201 { "paymentId": 12, "amount": 1092, "checkoutUrl": "https://checkout-staging.xendit.co/…", "mode": "test" }` | Guest (own booking)               |
| GET    | `/api/payments/online/status`  | Payment mode                                                           | none                                                                            | `200 { "enabled": true, "mode": "test", "provider": "Xendit", "message": "…" }`                                  | Public                            |
| POST   | `/api/payments/xendit/webhook` | Xendit callback (token-verified)                                       | Xendit invoice payload + `x-callback-token` header                              | `200 { "received": true, "status": "PAID" }` · `401` bad token                                                   | Xendit only                       |
| POST   | `/api/payments/:id/sync`       | Re-check a payment with Xendit after returning                         | none                                                                            | `200 { "payment": { "status": "paid", … } }`                                                                     | Owner of booking                  |
| GET    | `/api/payments/:id`            | Payment + booking for the checkout page                                | none                                                                            | `200 { "payment": {…}, "booking": {…} }`                                                                         | Owner of booking                  |
| POST   | `/api/payments/:id/simulate`   | Simulated checkout result (only without Xendit keys)                   | `{ outcome: "paid" \| "failed" }`                                               | `200 { "payment": {…} }` · `404` when Xendit is on                                                               | Guest (own)                       |
| GET    | `/api/payments`                | All payments                                                           | `?status&method&from&to`                                                        | `200 { "payments": [...] }`                                                                                      | Staff, owner                      |
| GET    | `/api/reports/today`           | Arrivals, departures, in-house                                         | none                                                                            | `200 { "arrivals": [...], "departures": [...], "inHouse": [...] }`                                               | Staff, owner                      |
| GET    | `/api/reports/summary`         | Occupancy and income                                                   | `?from&to` (inclusive)                                                          | `200 { "occupancy": { "rate": 12.5, … }, "income": { "total": 93608, … } }`                                      | Owner                             |
| GET    | `/api/reports/bookings.csv`    | CSV export (also saved in `exports/`)                                  | `?from&to`                                                                      | CSV file download                                                                                                | Owner                             |
| GET    | `/api/users`                   | Accounts                                                               | `?role&q&limit&offset`                                                          | `200 { "users": [...], "total": 66 }`                                                                            | Owner                             |
| POST   | `/api/users`                   | Create an account (e.g. staff)                                         | `{ name, email, phone, password, role }`                                        | `201 { "user": {…} }` · `409` email taken                                                                        | Owner                             |
| PATCH  | `/api/users/:id`               | Edit an account: name, email, mobile, role, new password, (de)activate | `{ name?, email?, phone?, role?, isActive?, password?, passwordConfirm? }`      | `200 { "user": {…} }` · `400` passwords differ · `409` email taken / own account                                 | Owner                             |
| GET    | `/api/health`                  | Health check                                                           | none                                                                            | `200 { "status": "ok", "version": "1.0.0", "today": "2026-12-08" }`                                              | Public                            |
| GET    | `/api/holidays`                | PH public holidays                                                     | `?year=2026`                                                                    | `200 { "source": "Nager.Date", "holidays": [ { "date": "2026-12-25", "name": "Araw ng Pasko" } ] }`              | Public                            |
| GET    | `/api/weather`                 | 7-day Lingayen beach forecast                                          | none                                                                            | `200 { "days": [ { "date": "2026-12-08", "tempMax": 32, "outlook": "good" } ], "stale": false }` · `503`         | Public                            |

## 8. External APIs and payment provider

| API                           | Link                   | Used for                                                                          | Key needed?                                     | Failure handling                                                                                                                                  |
| ----------------------------- | ---------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Nager.Date** v3             | https://date.nager.at  | Philippine public holidays → +30% holiday rate and holiday tags on quotes         | No                                              | 5 s timeout · cached 12 h per year · after a failure the API is skipped for 60 s · falls back to built-in fixed-date holidays and tells the guest |
| **Open-Meteo** forecast       | https://open-meteo.com | 7-day beach outlook for Lingayen (rain chance, wind, "good beach day")            | No                                              | 5 s timeout · cached 30 min · serves the last good forecast if the API is down · friendly 503 otherwise; booking is unaffected                    |
| **Xendit** (payment provider) | https://xendit.co      | Down payments and balances: GCash, Maya, QR Ph, cards on Xendit's hosted checkout | Yes: test secret key + callback token in `.env` | 10 s timeout · 502 with a friendly message · booking unchanged                                                                                    |

**Test mode only.** Xendit runs with **test keys**: no real money moves and real card numbers are never asked for; every payment screen is labelled. The amount always comes from our database, never from the browser. A payment is marked paid only when Xendit itself says the invoice is PAID: the webhook's `x-callback-token` is verified, then the server fetches the invoice from Xendit and checks the status and amount. Without keys (e.g. on a teammate's laptop) the system switches to a clearly labelled **simulated checkout** that goes through the same code path. Nager.Date notes its v3 endpoints end on 31 January 2027; the fallback list keeps pricing working after that.

**Payment proof (test mode):** _screenshots of the pay button, Xendit's test checkout, the paid booking with its reference number, and `GET /api/payments` JSON are added after the Railway deployment with the test keys._

## 9. Installation and run

Requires **Node.js 22 or newer** and Git.

```bash
git clone https://github.com/aron-d0/lingayen-cottage-booking.git
cd lingayen-cottage-booking
cp .env.example .env        # Windows: copy .env.example .env

npm start                   # installs dependencies (prestart), then starts on http://localhost:3000
# or, while developing:
npm run dev                 # restarts on every file save (node --watch, reads .env)

npm test                    # 215 tests, about 3 seconds, no internet needed
npm run seed                # reset the database to the sample data
npm run test:slop           # the same booking tests against the AI-slop version (most fail, on purpose)
```

On first start with an empty database the server loads the sample data by itself.

## 10. Environment variables

Matches [`.env.example`](.env.example). Never commit `.env`.

| Variable                | Required           | Example                                                 | Purpose                                                                         |
| ----------------------- | ------------------ | ------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `PORT`                  | No                 | `3000`                                                  | Port to listen on. Railway sets this itself.                                    |
| `DATABASE_URL`          | No                 | `file:data/baybay.db` · Railway: `file:/data/baybay.db` | SQLite file location. On Railway it must be inside the volume mount.            |
| `APP_URL`               | No                 | `http://localhost:3000`                                 | Base URL for payment return links (Railway's domain is detected automatically). |
| `XENDIT_SECRET_KEY`     | For online payment | `xnd_development_…`                                     | Xendit **test** secret key. Blank = simulated checkout.                         |
| `XENDIT_CALLBACK_TOKEN` | For online payment | from Xendit dashboard                                   | Verifies that webhooks really come from Xendit.                                 |
| `BCRYPT_ROUNDS`         | No                 | `10`                                                    | Password hashing cost.                                                          |

## 11. Database setup and sample data

The schema is created automatically on start-up ([`src/db/schema.js`](src/db/schema.js)); `npm run seed` resets it to the sample data.

```
users (id, name, email UNIQUE, phone, password_hash, role ∈ owner|staff|guest, is_active, created_at)
  │1
  ├──< sessions (id, user_id → users, token_hash UNIQUE, expires_at)
  │
  ├──< bookings (id, reference UNIQUE, unit_id → units, guest_id → users, check_in, check_out,
  │              nights (days for a cottage), guests, total_amount, down_payment, status, notes, cancel_reason,
  │              checked_in_at, checked_out_at, created_at)          CHECK (check_out > check_in)
  │                 │1
  │                 └──< payments (id, booking_id → bookings, kind ∈ down_payment|balance,
  │                                method ∈ cash|gcash|bank_transfer|online, amount, status,
  │                                reference_no UNIQUE, provider, provider_invoice_id, channel, paid_at)
units (id, code UNIQUE, name, kind ∈ cottage|room, capacity, base_rate, description, amenities, is_active)
  │1
  └──< bookings
audit_logs (id, actor_id → users, action, entity, entity_id, details JSON, created_at)
```

**Sample data** (`npm run seed`, made-up names, reserved test email domains, bcrypt-hashed passwords; dates are laid out around the day the seed runs, so the payment and history counts shift a little from day to day):

| Role / table                                                             | Records |
| ------------------------------------------------------------------------ | ------- |
| Owner accounts                                                           | 22      |
| Front desk staff accounts                                                | 22      |
| Guest accounts                                                           | 22      |
| Units (14 cottages, 8 rooms)                                             | 22      |
| Bookings (past, in-house, arriving today, upcoming, cancelled, no-shows) | 150     |
| Payments                                                                 | ~170    |
| Audit log entries (booking history)                                      | 570+    |

The test suite (`test/seed.test.js`) checks that the sample data obeys the system's own rules: no overlapping stays, every confirmed booking has its down payment, every checked-out stay is fully paid, no booking exceeds its unit's capacity, all passwords hashed.

**Demo log-ins** (test accounts only):

| Role                                   | Name (placeholder) | Email               | Password    |
| -------------------------------------- | ------------------ | ------------------- | ----------- |
| Owner                                  | Pedro Reyes        | `owner@baybay.test` | `owner1234` |
| Front desk                             | Maria Santos       | `staff@baybay.test` | `staff1234` |
| Guest (has upcoming and past bookings) | Juan Dela Cruz     | `guest@example.com` | `guest1234` |

The log-in page has a one-click button for each of these three.

Every other sample account uses its role's password (`owner1234`, `staff1234` or `guest1234`); the owner's Accounts tab lists them all.

## 12. Testing

```bash
npm test                          # runs every test/*.test.js with node --test
npm test > docs/test-results.txt  # saved output: docs/test-results.txt
```

**215 tests, all passing** ([docs/test-results.txt](docs/test-results.txt)):

| File                                       | Covers                                                                                                                                                                                        |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `test/pricing.test.js`                     | Base and holiday rates (no weekend surcharge), down-payment rounding, date rules with boundary cases (today, 14 nights, 365 days ahead)                                                       |
| `test/bookingRules.test.js`                | Every one of the 49 status pairs, plus the business rules (down payment before confirm, check-in date, balance before check-out, guest cancel cut-off)                                        |
| `test/dates.test.js`, `test/utils.test.js` | Date math (leap years, Feb 31, year boundaries, Manila time), PH phone/email/password rules, cookies, booking codes, CSV escaping and formula injection                                       |
| `test/externalApis.test.js`                | Nager.Date, Open-Meteo and Xendit with **`mock.method(globalThis, 'fetch')`**: resolved and rejected Promises, timeouts, 500s, caching, 60 s failure back-off, request de-duplication         |
| `test/api.auth.test.js`                    | Register, log in as every role, 400/401/403/404/409, sessions, deactivation, owner edits accounts and sets new passwords                                                                      |
| `test/api.bookings.test.js`                | Full booking lifecycle over real HTTP: 201/400/404/409, **two simultaneous bookings for the same nights (exactly one wins)**, edits, cancel, delete, 24-hour hold expiry, id-reuse regression |
| `test/api.payments.test.js`                | Simulated checkout, Xendit mocked end to end: forged webhook (401), webhook not believed until Xendit confirms, duplicate webhooks counted once, provider down (502); reports and CSV         |
| `test/booking-contract.test.js`            | The shared booking contract (also run against the AI-slop version)                                                                                                                            |
| `test/seed.test.js`                        | Sample data counts and integrity                                                                                                                                                              |

Each API test file starts the real app on a random port with a fresh in-memory database, and the internet is switched off, so tests never depend on outside services. A full walkthrough (sign up, book, edit, pay, cancel, delete, check in/out, owner edits) was also run in real Chrome.

![Test results](docs/screenshots/test-results.png)

## 13. Deployment

**Platform:** Railway (web service + persistent volume), deployed from the `main` branch on GitHub.

1. Push the repository to GitHub.
2. Railway → New project → Deploy from GitHub repo. Railway detects Node.js; the start command is `npm start`.
3. Add a **volume** mounted at `/data`, and set `DATABASE_URL=file:/data/baybay.db` (anywhere else on the container disk is wiped on every redeploy).
4. Add the variables from `.env.example` (`XENDIT_SECRET_KEY`, `XENDIT_CALLBACK_TOKEN`).
5. Settings → Networking → generate a domain. In the Xendit dashboard (test mode), set the invoice callback URL to `https://<domain>/api/payments/xendit/webhook`.
6. First start: the database is empty, so the server loads the sample data itself.

**Free-tier notes:** idle services sleep, and the first request takes a few seconds to wake it; open the live URL a few minutes before presenting. Railway reports the volume and usage limits on its billing page.

## 14. AI slop vs. engineered

The "before" was generated by an AI tool from one short prompt (_"Make a booking system for a beach resort with Node.js and Express"_) and accepted without review. It lives in [`ai-slop/`](ai-slop/) and is **never deployed**. The comparison is also inside the system at **`/compare`**.

| Main screen | Before (AI slop)                                     | After (engineered)                                               |
| ----------- | ---------------------------------------------------- | ---------------------------------------------------------------- |
| Desktop     | ![Slop desktop](public/img/compare/slop-desktop.png) | ![Engineered desktop](public/img/compare/engineered-desktop.png) |
| Phone       | ![Slop phone](public/img/compare/slop-phone.png)     | ![Engineered phone](public/img/compare/engineered-phone.png)     |

**One feature, tested both ways: creating a booking.** The same 10 tests in [`testing/bookingContract.js`](testing/bookingContract.js) run against both: `npm test` → engineered **10/10 pass**; `npm run test:slop` → AI slop **1/10 pass** ([docs/test-results-slop.txt](docs/test-results-slop.txt)). The slop version allows double bookings, trusts the price sent by the browser, accepts past dates and 31 February, ignores capacity, and has no 201/409 status codes.

| Aspect         | AI slop (before)                                                          | Engineered (after)                                                                                   |
| -------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Code structure | One 70-line `server.js`: routes, data and logic in a single file          | Routes → controllers → services → db, one concern per file                                           |
| Readability    | Loose `==`, magic numbers, no explanation of any rule                     | Named rules (`TRANSITIONS`, `PRICING_RULES`, `STAY_LIMITS`), comments explain _why_                  |
| Validation     | Only checks that three fields exist                                       | Validation middleware on every POST/PUT, then business rules (dates, capacity, stay length)          |
| Error handling | `200 { success: false }` for failures                                     | One error handler, correct codes (400/401/403/404/409/502/503), one JSON shape                       |
| Security       | Trusts browser price, key hard-coded, anyone can list/delete all bookings | Server-side prices, keys in `.env`, bcrypt, httpOnly cookie, roles, CSP, rate-limited log-in         |
| Accessibility  | Placeholder-only inputs, low contrast, `alert()` pop-ups                  | Labelled fields with linked errors, focus styles, skip link, themed dialogs, contrast in both themes |
| Responsiveness | `min-width: 1200px`: cut off on phones                                    | Fluid layout, tables become cards, tested at 390 px                                                  |
| Performance    | Four large third-party stock photos per visit                             | Self-hosted fonts, SVG art, cached API results, failure back-off                                     |
| Tests          | None                                                                      | 215 automated tests + real-browser walkthrough                                                       |
| Documentation  | None                                                                      | This README, architecture page, code comments                                                        |

## 15. AI usage disclosure

AI tools were used, as the course allows, and everything they produced was reviewed, tested and understood by the group before it was kept.

| Tool                        | Used for                                                                                                                                                                                                                                                                                      |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Claude Code** (Anthropic) | Generating the AI-slop "before" version from a single prompt; drafting and refactoring code, tests, the architecture page and this README; running the test suite and a real-browser walkthrough; reviewing for bugs (it found the SQLite id-reuse and slow-API issues fixed in the history). |

Every member can explain the final code in their own words; the design decisions (single-statement overlap guard, server-side pricing, provider-confirmed payments, 24-hour holds) are documented in comments next to the code that implements them.

## 16. Contributors

| Member                         | GitHub                                                   | Role                                                                            |
| ------------------------------ | -------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Aron Jay N. Dominguez (leader) | [@aron-d0](https://github.com/aron-d0)                   | Backend core: bookings, availability and pricing, payments (Xendit), deployment |
| Mariphil A. Marigmen           | [@mariphilmarigmen](https://github.com/mariphilmarigmen) | External APIs (Nager.Date, Open-Meteo) and guest-facing pages                   |
| Michael P. Esguerra            | [@MrPicklessssss](https://github.com/MrPicklessssss)     | Front desk and owner reports, CSV export, tests                                 |

---

_ELEC3: Special Topics on Web and Mobile (Node.js) · Instructor: Carl Gustaf Patrik B. Ferrer · Pangasinan State University Lingayen Campus_
