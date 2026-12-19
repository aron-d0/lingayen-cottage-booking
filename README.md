# Baybay: Beach Resort Cottage Reservation System

Cottage and room bookings for a Lingayen beach resort, with live availability, holiday-aware prices, test-mode down payments, and no double bookings.

**Live system:** https://baybay.up.railway.app · **Architecture:** [`/architecture`](https://baybay.up.railway.app/architecture) ([docs/architecture.html](docs/architecture.html)) · **AI slop vs. engineered:** [`/compare`](https://baybay.up.railway.app/compare)

![Node.js 22+](https://img.shields.io/badge/node-%3E%3D22-2b7448) ![Express 5](https://img.shields.io/badge/express-5-0e6b6a) ![Tests: 249 passing](https://img.shields.io/badge/tests-249%20passing-2b7448) ![Payments: test mode](https://img.shields.io/badge/payments-test%20mode-8f5d0c)

ELEC3 Case Study **CS-22** · Group 13 · BSIT IV, Pangasinan State University · SY 2026-2027

---

## 2. Problem statement, objectives and intended users

**Problem.** Resorts along Lingayen beach take cottage bookings through chat messages. Requests get buried, two groups are promised the same cottage for the same Saturday, and nobody can tell at a glance what is free, what was paid, or how full the resort was last month. The problem is worst on weekends and holidays, exactly when the resort earns most.

**Objectives**

1. Make it impossible to book one cottage or room twice for the same date, even when two people press "Book" at the same moment.
2. Show guests live availability and the exact price per day (base rate, or the holiday rate) before they commit.
3. Confirm bookings with a 30% down payment, paid online (test mode) or at the front desk, and track every peso until check-out.
4. Give the front desk one screen for today's check-ins, check-outs and guests staying now, plus every booking with the newest on top.
5. Give the owner occupancy and income reports, **monthly and annual stats that show which cottage or room sells best**, and a **formatted Excel export** (plus CSV).
6. Show everyone one **availability calendar**: which cottages and rooms are free on each date, with Philippine holidays marked.
7. Show a **photo of every cottage and room** while browsing, like a booking site.

**Intended users**

| Role                 | What they do                                                                                                                 |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| **Guest**            | Searches dates or the calendar, sees photos, books a cottage or room, pays the down payment online, changes dates, cancels.  |
| **Front desk staff** | Sees today's board, searches bookings, records cash/GCash/bank payments, confirms, checks guests in and out, marks no-shows. |
| **Resort owner**     | Everything staff can do, plus stats, reports, Excel/CSV export, the catalog (with photos), and account management.           |

**Assumptions the case left open.** The case card names the features but not these numbers, so we chose realistic values. Each is one setting in the file shown, for a resort to change.

| Value                                                                                                                          | Where it is set                                              |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| Down payment = 30% of the total                                                                                                | `src/services/pricing.js` → `PRICING_RULES.downPaymentRate`  |
| Holiday rate = base rate +30% (the case names holiday rates; holidays from Nager.Date)                                         | `src/services/pricing.js` → `PRICING_RULES.holidaySurcharge` |
| Cottages and rooms are booked the same way: check-in date to check-out date, charged per day (the check-out day isn't charged) | `src/services/pricing.js` → `validateStayDates`, `quoteStay` |
| One booking: at most 14 days, up to 365 days ahead                                                                             | `src/services/pricing.js` → `STAY_LIMITS`                    |
| Unpaid bookings free their dates after 24 hours                                                                                | `src/services/bookingRules.js` → `UNPAID_HOLD_HOURS`         |
| Sample cottages and rooms with their rates                                                                                     | `src/db/seed-data.js`                                        |
| Log-in limit: 10 failed tries per 15 minutes per network                                                                       | `src/middleware/rateLimits.js`                               |
| "Popular" tag: the three units with the most days booked over the last 30 days                                                 | `src/services/statsService.js` → `popularUnitIds`            |
| Up to 4 photos per unit; the first is the cover                                                                                | `src/services/photos.js` → `MAX_PHOTOS`                      |

## 3. Features

| Feature                                                                                                                                                                                                                                                                                                                                                                                      | Screenshot                                                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Search by date.** Every cottage and room that fits the group, with its photo, priced for the exact dates and marked free or booked; the three most-booked units carry a **Popular** tag. Plus a 7-day beach forecast.                                                                                                                                                                      | ![Home: search results with photos](docs/screenshots/home.png)                                                                                              |
| **Availability calendar** (`/calendar`, everyone). **Month view:** each date's holiday (+30%) and how many cottages and rooms are still free, with a bar; click a day for every free unit, with its photo and that day's price, and book it. **Week view:** one row per unit, one column per day, free (with the price, one click to book) or booked. Filter by cottages, rooms or one unit. | ![Calendar, month view](docs/screenshots/calendar-month.png) ![Calendar, week view](docs/screenshots/calendar-week.png)                                     |
| **Unit page.** Photo gallery (thumbnails, arrow keys, credit), two-month availability calendar (click your check-in day, then your check-out day), day-by-day price with holiday tags, 30% down payment.                                                                                                                                                                                     | ![Unit page with photos and quote](docs/screenshots/unit.png)                                                                                               |
| **Booking page.** Status, payments, full history; pay online, change dates (while unpaid), cancel, delete.                                                                                                                                                                                                                                                                                   | ![Booking after payment](docs/screenshots/booking-paid.png)                                                                                                 |
| **Validation everywhere.** Each wrong field is named, on the page and in the API.                                                                                                                                                                                                                                                                                                            | ![Sign-up validation](docs/screenshots/validation.png)                                                                                                      |
| **Front desk.** Checking in today, checking out today, staying now; every booking, newest first, searchable and filterable.                                                                                                                                                                                                                                                                  | ![Front desk](docs/screenshots/front-desk.png)                                                                                                              |
| **Owner stats, monthly and annual.** Revenue, bookings, days booked and occupancy, each against the month (or year) before; **every unit ranked** by days booked or revenue, so the best sellers stand out; cottages against rooms; and for a year, revenue per month.                                                                                                                       | ![Owner monthly stats](docs/screenshots/owner-reports.png) ![Owner annual stats](docs/screenshots/owner-annual.png)                                         |
| **Excel export** (owner, any date range), laid out like a well-made school sheet: title, a row of live counts (formulas), a colour key, a navy header that stays put, **rows coloured by status** (conditional formatting), a status drop-down, Days and Balance as formulas, filtered totals, and a **Per unit** sheet (COUNTIFS/SUMIFS, rank, data bars). The CSV export is still there.   | ![Excel export, Bookings sheet (as Excel shows it)](docs/screenshots/excel-export.png) ![Excel export, Per unit sheet](docs/screenshots/excel-per-unit.png) |
| **Unit photos.** 28 free-licensed photos, 4 per unit type; the owner picks up to 4 per unit (the first is the cover).                                                                                                                                                                                                                                                                        | ![Choosing a unit's photos](docs/screenshots/owner-photos.png)                                                                                              |
| **Architecture and Compare pages,** inside the app.                                                                                                                                                                                                                                                                                                                                          | ![Architecture page](docs/screenshots/architecture.png)                                                                                                     |

**How a stay is counted.** Cottages and rooms are booked the same way: the guest picks a check-in date and a check-out date, and the stay is charged per day, from the check-in day up to but not including the check-out day (Dec 12 → Dec 13 is 1 day). One double-booking guard and one pricing rule serve both. The front desk lists a stay under "Checking out today" on its check-out date. (The `nights` column stores the number of days booked.)

Other details: every conflict is shown at the field it concerns (dates already booked, more guests than the unit holds, an email or unit code already used, a payment above the balance), and refused actions show their reason under the button; every password box has a show/hide (eye) button; unpaid bookings hold their dates for 24 hours, then free them automatically; staff can't check a guest out until the balance is zero; every page works on a phone; payment status is confirmed with the provider, never taken from the browser.

## 4. Tech stack

| Layer              | Choice                                                                                                                                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Language / runtime | JavaScript (ES Modules), **Node.js 22+** (developed on Node 24)                                                                                                                                               |
| Framework          | **Express 5**                                                                                                                                                                                                 |
| Database           | **SQLite** through `@libsql/client` (asynchronous driver); a file on a Railway volume in production, in-memory for tests                                                                                      |
| Frontend           | Plain HTML, CSS and ES-module JavaScript (no framework); self-hosted fonts Archivo (headings) and Atkinson Hyperlegible Next (text, designed for low-vision readability), via `@fontsource-variable/*`        |
| npm packages       | `express`, `helmet`, `express-rate-limit`, `bcryptjs`, `@libsql/client`, `@fontsource-variable/archivo`, `@fontsource-variable/atkinson-hyperlegible-next`; dev: `prettier`. `npm audit`: 0 vulnerabilities   |
| Excel files        | Our own writer, `src/utils/xlsx.js` (no package): an .xlsx is a zip of XML files, and Node's `zlib` already compresses and checksums. The usual package (exceljs) brings 8 known vulnerabilities with no fix. |
| Testing            | Node.js built-in test runner (`node:test`, `node:assert`), `mock.method()` for external APIs                                                                                                                  |
| External services  | Nager.Date (holidays), Open-Meteo (weather), Xendit (payments, test mode)                                                                                                                                     |
| Hosting            | **Railway** (web service + persistent volume), source on GitHub                                                                                                                                               |

## 5. System architecture

Full page: [`docs/architecture.html`](docs/architecture.html), also served at **`/architecture`** in the running system (light and dark mode, works on a phone).

```
Users: Guest · Front desk · Owner
   │  HTTPS
Railway web service (npm start) ── Railway volume /data (SQLite file)
   │  HTML/CSS/JS · JSON
Frontend: /  /calendar  /unit  /booking  /bookings  /desk  /owner  /compare  /architecture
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
  services/              business logic: bookings, availability, calendar, pricing, rules, payments,
                         reports, stats, the Excel workbook, photos, APIs
  middleware/            auth, validate, sanitize, request logger, rate limit, error handler
  db/                    client, schema, seed script and seed data
  utils/                 dates, money, validators, codes (crypto), cookies, HttpError, xlsx (Excel writer)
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

| Method | Path                           | Description                                                            | Request body / query                                                                     | Sample response                                                                                                                                 | Role                              |
| ------ | ------------------------------ | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| POST   | `/api/auth/register`           | Create a guest account and log in                                      | `{ name, email, phone, password }`                                                       | `201 { "user": { "id": 67, "role": "guest", … } }`                                                                                              | Public                            |
| POST   | `/api/auth/login`              | Log in (sets httpOnly cookie)                                          | `{ email, password }`                                                                    | `200 { "user": { … } }` · `401 { "error": "Email or password is incorrect." }`                                                                  | Public                            |
| POST   | `/api/auth/logout`             | End the session                                                        | none                                                                                     | `204`                                                                                                                                           | Any                               |
| GET    | `/api/auth/me`                 | Who is logged in                                                       | none                                                                                     | `200 { "user": { … } }` or `{ "user": null }`                                                                                                   | Public                            |
| GET    | `/api/units`                   | Active cottages and rooms                                              | `?kind=cottage&guests=6`                                                                 | `200 { "units": [ { "id": 1, "code": "C-01", "baseRate": 800, … } ] }`                                                                          | Public                            |
| GET    | `/api/units/search`            | Units that fit, priced and marked free/booked                          | `?checkIn&checkOut&guests&kind`                                                          | `200 { "results": [ { "unit": {…}, "available": true, "total": 2880 } ], "holidayNights": [...] }`                                              | Public                            |
| GET    | `/api/units/quote`             | Price one stay day by day                                              | `?unitId&checkIn&checkOut&guests`                                                        | `200 { "quote": { "breakdown": [...], "total": 10640, "downPayment": 3192, "available": true } }`                                               | Public                            |
| GET    | `/api/units/photos`            | The photo library (28 photos with alt text and credits)                | none                                                                                     | `200 { "photos": [ { "id": "nipa-kubo-1", "src": "/img/units/nipa-kubo-1.webp", "credit": {…} } ] }`                                            | Public                            |
| GET    | `/api/units/:id`               | One unit, with its photos (first = cover)                              | none                                                                                     | `200 { "unit": { …, "photos": [...] } }` · `404`                                                                                                | Public                            |
| GET    | `/api/units/:id/availability`  | Taken date ranges (no guest details)                                   | `?from&to`                                                                               | `200 { "booked": [ { "checkIn": "2026-12-24", "checkOut": "2026-12-26" } ] }`                                                                   | Public                            |
| POST   | `/api/units`                   | Add a unit                                                             | `{ code, name, kind, capacity, baseRate, description?, amenities?, photos?, isActive? }` | `201 { "unit": {…} }` · `409` duplicate code · `400` unknown photo                                                                              | Owner                             |
| PUT    | `/api/units/:id`               | Edit a unit                                                            | same as POST                                                                             | `200 { "unit": {…} }`                                                                                                                           | Owner                             |
| DELETE | `/api/units/:id`               | Delete a never-booked unit                                             | none                                                                                     | `204` · `409` has bookings (deactivate instead)                                                                                                 | Owner                             |
| GET    | `/api/bookings`                | List (guests: own only)                                                | `?status&q&from&to&unitId&sort&limit&offset`                                             | `200 { "bookings": [...], "total": 150 }`                                                                                                       | Logged in                         |
| GET    | `/api/bookings/:id`            | One booking with payments and history                                  | none                                                                                     | `200 { "booking": {…}, "payments": [...], "history": [...] }` · `404`                                                                           | Owner of booking, staff, owner    |
| POST   | `/api/bookings`                | Book (price is computed by the server)                                 | `{ unitId, checkIn, checkOut, guests, notes?, guestId? (staff) }`                        | `201 { "booking": { "reference": "BB-20261224-7K3Q", "status": "pending", … } }` · `409` dates taken                                            | Logged in                         |
| PUT    | `/api/bookings/:id`            | Change dates (unpaid only), guests, notes                              | `{ checkIn?, checkOut?, guests?, notes? }`                                               | `200 { "booking": {…} }` · `409`                                                                                                                | Owner of booking, staff, owner    |
| PATCH  | `/api/bookings/:id/status`     | Confirm, check in, check out, cancel, no-show                          | `{ status, reason? }`                                                                    | `200 { "booking": {…} }` · `409 { "error": "Collect the remaining balance of ₱4,550 before check-out." }`                                       | Guest (cancel only), staff, owner |
| DELETE | `/api/bookings/:id`            | Delete an unpaid booking                                               | none                                                                                     | `204` · `409` has payments                                                                                                                      | Owner of booking, owner           |
| GET    | `/api/bookings/:id/payments`   | Payments for one booking                                               | none                                                                                     | `200 { "payments": [...] }`                                                                                                                     | Owner of booking, staff, owner    |
| POST   | `/api/bookings/:id/payments`   | Record a desk payment                                                  | `{ amount, method: cash/gcash/bank_transfer, referenceNo? }`                             | `201 { "payment": {…} }` · `400` more than owed                                                                                                 | Staff, owner                      |
| POST   | `/api/bookings/:id/checkout`   | Start online payment for the amount due                                | none                                                                                     | `201 { "paymentId": 12, "amount": 1092, "checkoutUrl": "https://checkout-staging.xendit.co/…", "mode": "test" }`                                | Guest (own booking)               |
| GET    | `/api/payments/online/status`  | Payment mode                                                           | none                                                                                     | `200 { "enabled": true, "mode": "test", "provider": "Xendit", "message": "…" }`                                                                 | Public                            |
| POST   | `/api/payments/xendit/webhook` | Xendit callback (token-verified)                                       | Xendit invoice payload + `x-callback-token` header                                       | `200 { "received": true, "status": "PAID" }` · `401` bad token                                                                                  | Xendit only                       |
| POST   | `/api/payments/:id/sync`       | Re-check a payment with Xendit after returning                         | none                                                                                     | `200 { "payment": { "status": "paid", … } }`                                                                                                    | Owner of booking                  |
| GET    | `/api/payments/:id`            | Payment + booking for the checkout page                                | none                                                                                     | `200 { "payment": {…}, "booking": {…} }`                                                                                                        | Owner of booking                  |
| POST   | `/api/payments/:id/simulate`   | Simulated checkout result (only without Xendit keys)                   | `{ outcome: "paid" \| "failed" }`                                                        | `200 { "payment": {…} }` · `404` when Xendit is on                                                                                              | Guest (own)                       |
| GET    | `/api/payments`                | All payments                                                           | `?status&method&from&to`                                                                 | `200 { "payments": [...] }`                                                                                                                     | Staff, owner                      |
| GET    | `/api/reports/today`           | Check-ins, check-outs, staying now                                     | none                                                                                     | `200 { "arrivals": [...], "departures": [...], "inHouse": [...] }`                                                                              | Staff, owner                      |
| GET    | `/api/reports/summary`         | Occupancy and income                                                   | `?from&to` (inclusive)                                                                   | `200 { "occupancy": { "rate": 12.5, … }, "income": { "total": 93608, … } }`                                                                     | Owner                             |
| GET    | `/api/reports/bookings.csv`    | CSV export (also saved in `exports/`)                                  | `?from&to`                                                                               | CSV file download                                                                                                                               | Owner                             |
| GET    | `/api/reports/bookings.xlsx`   | Formatted Excel export (also saved in `exports/`)                      | `?from&to`                                                                               | `.xlsx` download: Bookings, Per unit and Read Me sheets                                                                                         | Owner                             |
| GET    | `/api/reports/stats`           | Monthly or annual stats, every unit ranked                             | `?period=month&value=2026-12` · `?period=year&value=2026`                                | `200 { "totals": { "revenue": 147779, "days": 77, … }, "change": { "revenue": -17.6 }, "units": [ { "rank": 1, … } ], "months": [...] (year) }` | Owner                             |
| GET    | `/api/calendar`                | Free cottages and rooms per date, holidays, booked ranges              | `?from&to` (≤ 42 days) `&kind&unitId`                                                    | `200 { "days": [ { "date": "2026-12-25", "holiday": "Araw ng Pasko", "free": { "cottage": { "free": 13, "total": 14 } } } ], "booked": [...] }` | Public                            |
| GET    | `/api/users`                   | Accounts                                                               | `?role&q&limit&offset`                                                                   | `200 { "users": [...], "total": 66 }`                                                                                                           | Owner                             |
| POST   | `/api/users`                   | Create an account (e.g. staff)                                         | `{ name, email, phone, password, role }`                                                 | `201 { "user": {…} }` · `409` email taken                                                                                                       | Owner                             |
| PATCH  | `/api/users/:id`               | Edit an account: name, email, mobile, role, new password, (de)activate | `{ name?, email?, phone?, role?, isActive?, password?, passwordConfirm? }`               | `200 { "user": {…} }` · `400` passwords differ · `409` email taken / own account                                                                | Owner                             |
| GET    | `/api/health`                  | Health check                                                           | none                                                                                     | `200 { "status": "ok", "version": "1.0.0", "today": "2026-12-08" }`                                                                             | Public                            |
| GET    | `/api/holidays`                | PH public holidays                                                     | `?year=2026`                                                                             | `200 { "source": "Nager.Date", "holidays": [ { "date": "2026-12-25", "name": "Araw ng Pasko" } ] }`                                             | Public                            |
| GET    | `/api/weather`                 | 7-day Lingayen beach forecast                                          | none                                                                                     | `200 { "days": [ { "date": "2026-12-08", "tempMax": 32, "outlook": "good" } ], "stale": false }` · `503`                                        | Public                            |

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

npm test                    # 249 tests, about 6 seconds, no internet needed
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
  │              nights (days booked), guests,   total_amount, down_payment, status, notes, cancel_reason,
  │              checked_in_at, checked_out_at, created_at)          CHECK (check_out > check_in)
  │                 │1
  │                 └──< payments (id, booking_id → bookings, kind ∈ down_payment|balance,
  │                                method ∈ cash|gcash|bank_transfer|online, amount, status,
  │                                reference_no UNIQUE, provider, provider_invoice_id, channel, paid_at)
units (id, code UNIQUE, name, kind ∈ cottage|room, capacity, base_rate, description, amenities,
       photos (JSON list of photo ids, first = cover), is_active)
  │1
  └──< bookings
audit_logs (id, actor_id → users, action, entity, entity_id, details JSON, created_at)
```

**Sample data** (`npm run seed`, made-up names, reserved test email domains, bcrypt-hashed passwords; dates are laid out around the day the seed runs, so the payment and history counts shift a little from day to day):

| Role / table                                                                                                                                                                                                                | Records |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Owner accounts                                                                                                                                                                                                              | 22      |
| Front desk staff accounts                                                                                                                                                                                                   | 22      |
| Guest accounts                                                                                                                                                                                                              | 22      |
| Units (14 cottages, 8 rooms)                                                                                                                                                                                                | 22      |
| Bookings: 150 around today (past, in-house, arriving today, upcoming, cancelled, no-shows) plus about 240 finished stays over the year before, busiest in summer and December, so the annual stats have a real year to show | ~390    |
| Payments                                                                                                                                                                                                                    | ~600    |
| Audit log entries (booking history)                                                                                                                                                                                         | 1,500+  |
| Unit photos (4 per unit type; each unit shows 3, with its own cover)                                                                                                                                                        | 28      |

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

Every test uses Node.js's built-in test runner (`node:test` with `node:assert`), so there is nothing extra to install. Each API test file starts the real app on a random port with a fresh in-memory database and the internet switched off, so tests never touch real data or call a real service; tests of the outside services mock `fetch`.

**How to run them:**

```bash
npm test                                   # every test/*.test.js, results on screen
npm test > docs/test-results.txt 2>&1      # save the results to a file
node --test test/api.calendar-stats.test.js   # just one file
```

**Results: 249 tests in 44 groups, all passing** (`ℹ pass 249 · ℹ fail 0`). Full output below and in [docs/test-results.txt](docs/test-results.txt).

![Test results](docs/screenshots/test-results.png)

| File                                       |   Tests | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------ | ------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `test/pricing.test.js`                     |      16 | Base and holiday rates (no weekend surcharge), down-payment rounding, date rules with boundary cases (today, 14 days, 365 days ahead)                                                                                                                                                                                                                                                                                                                                                           |
| `test/bookingRules.test.js`                |      60 | Every one of the 49 status pairs, plus the business rules (down payment before confirm, check-in date, balance before check-out, guest cancel cut-off)                                                                                                                                                                                                                                                                                                                                          |
| `test/dates.test.js`, `test/utils.test.js` | 12 + 20 | Date math (leap years, Feb 31, year boundaries, Manila time), PH phone/email/password rules, cookies, booking codes, CSV escaping and formula injection                                                                                                                                                                                                                                                                                                                                         |
| `test/externalApis.test.js`                |      17 | Nager.Date, Open-Meteo and Xendit with **`mock.method(globalThis, 'fetch')`**: resolved and rejected Promises, timeouts, 500s, caching, 60 s failure back-off, request de-duplication                                                                                                                                                                                                                                                                                                           |
| `test/api.auth.test.js`                    |      21 | Register, log in as every role, 400/401/403/404/409, sessions, deactivation, owner edits accounts and sets new passwords                                                                                                                                                                                                                                                                                                                                                                        |
| `test/api.bookings.test.js`                |      34 | Full booking lifecycle over real HTTP: 201/400/404/409, **two simultaneous bookings for the same dates (exactly one wins)**, edits, cancel, delete, 24-hour hold expiry, id-reuse regression                                                                                                                                                                                                                                                                                                    |
| `test/api.payments.test.js`                |      18 | Simulated checkout, Xendit mocked end to end: forged webhook (401), webhook not believed until Xendit confirms, duplicate webhooks counted once, provider down (502); reports and CSV                                                                                                                                                                                                                                                                                                           |
| `test/api.calendar-stats.test.js`          |      23 | Calendar: free counts, a new booking takes its date, holidays and the +30% rate, past days, bad ranges (400). Photos: seeded, served, chosen by the owner, kept on edit, unknown/duplicate/too many refused. Popular tag. Stats: roles (403), ranking order, revenue matches the income report, 12 months add up to the year, nothing to compare with, bad input (400). Excel: roles, real file, frozen header, filters, formulas, status colours, drop-down, totals match the CSV, empty range |
| `test/xlsx.test.js`                        |       9 | The Excel writer: column letters, Excel dates, XML escaping, CRC-32 check value, zip round-trip, every required part, formulas with results, worksheet element order, styles                                                                                                                                                                                                                                                                                                                    |
| `test/booking-contract.test.js`            |      10 | The shared booking contract (also run against the AI-slop version)                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `test/seed.test.js`                        |       9 | Sample data counts and integrity: no overlapping stays, payments match each status, no booking over capacity                                                                                                                                                                                                                                                                                                                                                                                    |

A full walkthrough (sign up, book, edit, pay, cancel, delete, check in/out, calendar, stats, Excel download, choosing photos) was also run in real Chrome. The Excel file was opened in Microsoft Excel: no repair warning, and every formula recalculated (63 bookings, ₱128,735 paid in, for December).

<details>
<summary><strong>Full output of <code>npm test</code></strong> (249 tests). The <code>[holidays]</code> lines are expected: the internet is off in tests, so the holiday service falls back to its fixed-date list, which is one of the things being tested.</summary>

```text

> lingayen-cottage-booking@1.0.0 test
> node --test

▶ POST /api/auth/register
  ✔ 201: creates a guest account and logs it in (1840.041937ms)
  ✔ 400: lists every invalid field (117.697649ms)
  ✔ 400: a role sent by the browser is ignored, so nobody can sign up as owner (10.730398ms)
  ✔ 409: an email can only be registered once (4.122885ms)
✔ POST /api/auth/register (3274.431433ms)
▶ POST /api/auth/login
  ✔ 200: the sample owner account can log in (453.353677ms)
  ✔ 200: the sample staff account can log in (28.655779ms)
  ✔ 200: the sample guest account can log in (21.065ms)
  ✔ 401: wrong password, with the same message as an unknown email (1083.231081ms)
  ✔ 400: malformed JSON gets a clean JSON error, not a stack trace (9.800547ms)
✔ POST /api/auth/login (1597.305341ms)
▶ sessions
  ✔ 401: protected routes need a log-in (5.962747ms)
  ✔ 204: logging out ends the session (26.561ms)
  ✔ a deactivated account is logged out immediately and cannot log back in (421.792188ms)
  ✔ 409: owners cannot deactivate themselves (11.328002ms)
✔ sessions (466.276287ms)
▶ owner account management (PATCH /api/users/:id)
  ✔ 200: the owner edits name, email and mobile number (14.363467ms)
  ✔ a new password works at once and logs the person out everywhere (53.807395ms)
  ✔ the owner can change their own password and stays logged in (204.710556ms)
  ✔ 400/409: mismatched, missing, weak or taken values are refused (42.638017ms)
  ✔ 403: only the owner manages accounts (508.346997ms)
✔ owner account management (PATCH /api/users/:id) (862.048359ms)
▶ roles
  ✔ 403: a guest cannot open owner or staff endpoints (25.030391ms)
  ✔ 403: staff can use the front desk but not owner reports (16.28436ms)
  ✔ 404: an unknown API route answers in JSON (5.573194ms)
✔ roles (47.963332ms)
▶ GET /api/units and quotes (public)
  ✔ 200: lists active units without logging in (10.08458ms)
  ✔ 404: an unknown unit (7.939983ms)
[holidays] Holiday API could not be reached. Using fixed-date holidays for 2027.
  ✔ 200: a quote prices each night and works even when the holiday API is offline (194.681204ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ 200: search lists units that fit the group, available ones first (47.907414ms)
  ✔ 400: search with check-out before check-in (3.598587ms)
  ✔ 400: a quote for more guests than the room holds (302.570462ms)
✔ GET /api/units and quotes (public) (3785.914324ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
▶ POST /api/bookings
  ✔ 201: a guest books a room; the price comes from the server, not the request (15.823934ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ 409: the same room cannot be booked for overlapping nights (5.317791ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ 201: back-to-back stays are fine (check-out day is free for the next guest) (10.484762ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ two guests booking the same weekend at the same instant: exactly one wins (27.396937ms)
  ✔ 400: check-out before check-in (4.016404ms)
  ✔ 400: a date in the past (537.705469ms)
  ✔ 400: missing fields are each named (7.046886ms)
  ✔ 404: booking a unit that does not exist (6.9286ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ 201: staff can book on behalf of a registered guest (phone or walk-in reservation) (17.277738ms)
✔ POST /api/bookings (634.38761ms)
▶ GET /api/bookings
  ✔ a guest sees only their own bookings (21.365304ms)
  ✔ staff see everyone, and can search by reference (15.204223ms)
  ✔ 404: a guest opening another guest's booking (not 403, so its existence isn't revealed) (295.638337ms)
  ✔ 400: an invalid filter (8.231751ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ sort=newest puts the booking made last on top (the front desk's list) (13.449227ms)
✔ GET /api/bookings (354.764919ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
▶ PUT /api/bookings/:id (edit)
  ✔ 200: a guest changes the dates of an unpaid booking and it is re-priced (15.733367ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ 409: moving onto nights someone else holds (16.525827ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ 400: more guests than the unit holds (10.787014ms)
✔ PUT /api/bookings/:id (edit) (43.535761ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
▶ PATCH /api/bookings/:id/status (the stay, start to finish)
  ✔ pay → confirm → check in → collect balance → check out (55.085038ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ a guest can cancel their own booking but not check in (126.54654ms)
✔ PATCH /api/bookings/:id/status (the stay, start to finish) (505.236679ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
▶ DELETE /api/bookings/:id
  ✔ 204: a guest deletes their own unpaid booking (147.415174ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ 409: a booking with payments cannot be deleted (cancel it instead) (15.886064ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ 403: staff cannot delete bookings (7.880277ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ regression: a new booking never reuses a deleted booking's id (or inherits its history) (441.509162ms)
  ✔ 404: deleting a booking that does not exist (8.190483ms)
✔ DELETE /api/bookings/:id (621.291847ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
▶ unpaid holds expire
  ✔ an unpaid booking older than 24 hours frees its dates (16.869429ms)
✔ unpaid holds expire (17.650747ms)
▶ units (owner)
  ✔ 201 → 200 → 204: create, edit and delete a unit (12.321249ms)
  ✔ 409: duplicate unit code; 409: deleting a unit with booking history (11.660981ms)
  ✔ 400: a unit with an invalid rate and type (4.598887ms)
✔ units (owner) (28.863413ms)
[holidays] Holiday API could not be reached. Using fixed-date holidays for 2026.
▶ GET /api/calendar (public)
  ✔ 200: every date with free counts, and booked dates without guest details (9.119657ms)
[holidays] Holiday API could not be reached. Using fixed-date holidays for 2027.
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ a new booking takes its unit off that date (15.916576ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2026.
  ✔ holidays are marked and priced +30% (fixed-date list while the API is offline) (3.817988ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2026.
  ✔ past dates are flagged (4.64891ms)
  ✔ 400: the end before the start, more than 42 days, or a bad type (505.569829ms)
✔ GET /api/calendar (public) (3821.852014ms)
▶ Unit photos
  ✔ every seeded unit has three photos, and units of one type have different covers (5.793354ms)
  ✔ the library lists all 28 photos with their credits (11.816727ms)
  ✔ the photo files are served (407.302677ms)
  ✔ the owner chooses photos; an edit without photos keeps them (22.166078ms)
  ✔ 400: an unknown photo, the same photo twice, or more than four, each under Photos (25.924025ms)
  ✔ a new unit without photos has none (the page draws it instead) (17.761623ms)
✔ Unit photos (491.508298ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
▶ Popular tag on search results
  ✔ at most three units are popular, and only units that were booked (11.132091ms)
✔ Popular tag on search results (11.354252ms)
▶ GET /api/reports/stats (owner)
  ✔ 403 for guests and front-desk staff (8.538939ms)
  ✔ a month: totals, the change from last month, and every unit ranked by days booked (278.061631ms)
  ✔ a month's revenue matches the income report for the same dates (17.098482ms)
  ✔ a year: twelve months that add up to the year, with the past year in the sample data (86.71872ms)
  ✔ nothing to compare with gives null, not a division by zero (256.568405ms)
  ✔ 400: a bad period or value (10.423539ms)
✔ GET /api/reports/stats (owner) (658.141486ms)
▶ GET /api/reports/bookings.xlsx (owner)
  ✔ 403 for front-desk staff (70.57132ms)
  ✔ 200: a real Excel file with the three sheets (22.291278ms)
  ✔ the Bookings sheet: frozen header, filters, formulas, colours by status and a status drop-down (13.20638ms)
  ✔ the cached totals match the database (20.79858ms)
  ✔ a range with no bookings still makes a valid file (16.008933ms)
✔ GET /api/reports/bookings.xlsx (owner) (362.929783ms)
▶ simulated mode (no Xendit keys)
  ✔ status endpoint says so plainly (13.374287ms)
[holidays] Holiday API could not be reached. Using fixed-date holidays for 2027.
  ✔ pay the down payment → the booking confirms itself (50.990652ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ a failed payment leaves the booking pending (64.67032ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ 409: the same payment cannot be completed twice (65.112903ms)
  ✔ 404: a guest cannot start a payment on someone else's booking (21.99569ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ 403: staff cannot use the guest checkout (66.959673ms)
✔ simulated mode (no Xendit keys) (1912.957798ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
▶ Xendit test mode (provider mocked)
  ✔ checkout creates an invoice for the down payment from our database (12.808993ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ 401: a webhook without the callback token is rejected and changes nothing (21.349893ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ a webhook that SAYS paid is not believed until Xendit confirms it (71.475249ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ returning from checkout re-checks with Xendit (works without a webhook, e.g. on localhost) (18.41127ms)
  ✔ an unknown invoice is acknowledged but ignored (the Xendit account may serve other apps) (3.471156ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ 404: the simulated checkout is switched off while real test keys are set (35.28614ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ 502: Xendit being down gives a friendly error, and the booking is unchanged (32.571593ms)
✔ Xendit test mode (provider mocked) (196.874922ms)
▶ reports (owner)
  ✔ summary: occupancy and income for this month (19.10155ms)
  ✔ 400: an end date before the start date (40.818181ms)
  ✔ CSV export downloads a file with a header row (32.748954ms)
  ✔ today board for the front desk (10.164158ms)
  ✔ today board: cottages and rooms check out on their check-out date, the same rule for both (7.727751ms)
✔ reports (owner) (111.016859ms)
[holidays] Holiday API could not be reached. Using fixed-date holidays for 2027.
▶ booking contract: engineered system
  ✔ 1. a valid booking is created with 201 Created (126.144705ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ 2. the same unit cannot be double-booked for overlapping nights (409) (16.67194ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ 3. two simultaneous requests for the same nights: only one succeeds (59.390869ms)
  ✔ 4. check-out before check-in is rejected (400) (18.307005ms)
  ✔ 5. a check-in date in the past is rejected (400) (9.104014ms)
  ✔ 6. an impossible date like Feb 31 is rejected (400) (12.261729ms)
  ✔ 7. more guests than the unit holds is rejected (400) (6.22866ms)
  ✔ 8. missing fields are rejected (400) (4.744306ms)
[holidays] Holiday API failed moments ago; not retrying yet. Using fixed-date holidays for 2027.
  ✔ 9. a price sent by the browser is ignored; the server computes it (17.661595ms)
  ✔ 10. errors use one JSON shape: { "error": "message" } (4.999538ms)
✔ booking contract: engineered system (1873.673929ms)
▶ canTransition: every status pair
  ✔ pending → pending is blocked (1.821218ms)
  ✔ pending → confirmed is allowed (0.286414ms)
  ✔ pending → checked_in is blocked (0.115106ms)
  ✔ pending → checked_out is blocked (1.668816ms)
  ✔ pending → cancelled is allowed (0.147881ms)
  ✔ pending → no_show is blocked (0.09044ms)
  ✔ pending → expired is allowed (0.103666ms)
  ✔ confirmed → pending is blocked (0.094404ms)
  ✔ confirmed → confirmed is blocked (0.118159ms)
  ✔ confirmed → checked_in is allowed (0.155288ms)
  ✔ confirmed → checked_out is blocked (0.093507ms)
  ✔ confirmed → cancelled is allowed (0.06342ms)
  ✔ confirmed → no_show is allowed (0.048685ms)
  ✔ confirmed → expired is blocked (0.055407ms)
  ✔ checked_in → pending is blocked (0.055291ms)
  ✔ checked_in → confirmed is blocked (0.045707ms)
  ✔ checked_in → checked_in is blocked (0.042587ms)
  ✔ checked_in → checked_out is allowed (0.042709ms)
  ✔ checked_in → cancelled is blocked (0.063384ms)
  ✔ checked_in → no_show is blocked (0.045028ms)
  ✔ checked_in → expired is blocked (0.056345ms)
  ✔ checked_out → pending is blocked (0.047464ms)
  ✔ checked_out → confirmed is blocked (0.042593ms)
  ✔ checked_out → checked_in is blocked (0.041201ms)
  ✔ checked_out → checked_out is blocked (0.042058ms)
  ✔ checked_out → cancelled is blocked (0.040977ms)
  ✔ checked_out → no_show is blocked (0.04172ms)
  ✔ checked_out → expired is blocked (0.041281ms)
  ✔ cancelled → pending is blocked (0.041592ms)
  ✔ cancelled → confirmed is blocked (0.059536ms)
  ✔ cancelled → checked_in is blocked (0.040383ms)
  ✔ cancelled → checked_out is blocked (0.040932ms)
  ✔ cancelled → cancelled is blocked (0.042235ms)
  ✔ cancelled → no_show is blocked (0.040331ms)
  ✔ cancelled → expired is blocked (0.253782ms)
  ✔ no_show → pending is blocked (0.072343ms)
  ✔ no_show → confirmed is blocked (0.050603ms)
  ✔ no_show → checked_in is blocked (0.045573ms)
  ✔ no_show → checked_out is blocked (0.060007ms)
  ✔ no_show → cancelled is blocked (0.043873ms)
  ✔ no_show → no_show is blocked (0.058658ms)
  ✔ no_show → expired is blocked (0.052857ms)
  ✔ expired → pending is blocked (0.050088ms)
  ✔ expired → confirmed is blocked (0.056014ms)
  ✔ expired → checked_in is blocked (0.050569ms)
  ✔ expired → checked_out is blocked (0.050233ms)
  ✔ expired → cancelled is blocked (0.055752ms)
  ✔ expired → no_show is blocked (0.067095ms)
  ✔ expired → expired is blocked (0.312871ms)
✔ canTransition: every status pair (10.006713ms)
▶ isFinal
  ✔ checked_out, cancelled, no_show and expired are final (0.208448ms)
  ✔ pending, confirmed and checked_in are not (0.646166ms)
✔ isFinal (1.015829ms)
▶ assertCanTransition: business rules
  ✔ confirming needs the full down payment (2.663081ms)
  ✔ boundary: check-in is allowed on the check-in date, not the day before (0.276547ms)
  ✔ boundary: check-in is refused on the check-out date (the stay is over) (0.280656ms)
  ✔ check-out needs the whole balance paid (0.60132ms)
  ✔ guests may cancel, but nothing else (0.402044ms)
  ✔ boundary: a guest cannot cancel on the arrival day itself (0.175793ms)
  ✔ a final status cannot be changed, with a 409 (0.133675ms)
  ✔ "expired" can only be set by the system, never by hand (0.117449ms)
  ✔ an unknown status is a 400 (0.142494ms)
✔ assertCanTransition: business rules (5.236248ms)
▶ parseIsoDate
  ✔ accepts a real calendar date (3.232618ms)
  ✔ rejects impossible dates that JavaScript would silently roll over (0.243274ms)
  ✔ rejects other formats (0.150362ms)
  ✔ boundary: accepts Feb 29 only in leap years (0.240029ms)
✔ parseIsoDate (5.76199ms)
▶ nightsBetween / eachNight / addDays
  ✔ counts nights, not days (0.967806ms)
  ✔ crosses month and year boundaries correctly (0.179881ms)
  ✔ boundary: same-day range has zero nights (0.434057ms)
✔ nightsBetween / eachNight / addDays (3.227426ms)
▶ rangesOverlap
  ✔ detects a stay inside another (0.371576ms)
  ✔ separate stays do not overlap (0.269147ms)
  ✔ boundary: back-to-back stays (same-day turnover) do not overlap (0.318073ms)
✔ rangesOverlap (1.431058ms)
▶ todayInManila
  ✔ uses Philippine time, not the server clock (122.836347ms)
  ✔ boundary: just before midnight in Manila is still the same day (0.862284ms)
✔ todayInManila (124.01167ms)
[holidays] Holiday API could not be reached. Using fixed-date holidays for 2026.
[weather] Open-Meteo returned 502
▶ Nager.Date holidays
  ✔ resolves with just the date and name of each holiday (191.936266ms)
  ✔ caches a year, so the API is called once, not on every quote (6.633589ms)
  ✔ rejects with HolidayApiError when the API answers 500 (2.326571ms)
  ✔ rejects with a clear message on timeout (1.01016ms)
  ✔ after a failure, the API is not called again for a minute (no 5-second wait on every quote) (4.716228ms)
  ✔ the calendar falls back to fixed-date holidays instead of failing a booking (1.354631ms)
✔ Nager.Date holidays (219.280053ms)
▶ Open-Meteo beach forecast
  ✔ beachOutlook: storms or strong wind are poor, likely rain is fair, else good (0.341171ms)
  ✔ boundary: wind of exactly 40 km/h already counts as poor (0.181972ms)
  ✔ describeWeatherCode turns WMO codes into words (0.241805ms)
  ✔ toForecastDays turns parallel arrays into one object per day (0.689322ms)
  ✔ getBeachForecast resolves with the forecast (3.177408ms)
  ✔ getBeachForecast rejects with a friendly 503 when the API is down and nothing is cached (0.994222ms)
  ✔ 20 simultaneous requests share one API call (0.695963ms)
✔ Open-Meteo beach forecast (6.886736ms)
▶ Xendit (test mode)
  ✔ createInvoice sends the amount with Basic auth and returns the checkout URL (1.405209ms)
  ✔ a rejected request becomes a friendly 502, without leaking Xendit details (0.75301ms)
  ✔ only the configured callback token is accepted (1.359721ms)
  ✔ boundary: with no token configured, every webhook is refused (0.307313ms)
✔ Xendit (test mode) (4.069675ms)
▶ nightlyRate
  ✔ a regular day costs the base rate (1.967834ms)
  ✔ a Saturday that is not a holiday also costs the base rate (no weekend surcharge) (0.206086ms)
  ✔ a holiday adds the holiday surcharge (0.171949ms)
  ✔ boundary: the day after a holiday is back to the base rate (0.272125ms)
✔ nightlyRate (7.648942ms)
▶ quoteStay
  ✔ totals each night and takes 30% as the down payment (7.13068ms)
  ✔ rejects a unit without a valid rate (1.840268ms)
  ✔ boundary: down payment is rounded to whole pesos (0.288273ms)
✔ quoteStay (9.815534ms)
▶ validateStayDates
  ✔ accepts a normal future stay and returns the night count (3.190503ms)
  ✔ rejects check-in in the past (0.361809ms)
  ✔ rejects check-out on or before check-in (0.429892ms)
  ✔ one rule for cottages and rooms: days from check-in up to the check-out day (1.655033ms)
  ✔ each date problem names the input it belongs to (0.385161ms)
  ✔ rejects malformed dates (0.141487ms)
  ✔ boundary: check-in today is allowed (0.405459ms)
  ✔ boundary: exactly the maximum nights is allowed, one more is not (1.637945ms)
  ✔ boundary: bookings open exactly 365 days ahead, not 366 (2.272094ms)
✔ validateStayDates (11.273564ms)
▶ sample data (npm run seed)
  ✔ at least 20 accounts for every role (6.460227ms)
  ✔ at least 20 records in every main table (5.354776ms)
  ✔ the demo log-ins use placeholder names that no other account shares (0.792131ms)
  ✔ every password is stored as a bcrypt hash, never as plain text (0.284639ms)
  ✔ only reserved test domains are used for emails (no real personal data) (0.275856ms)
  ✔ no two real stays share a unit on the same night (1.813881ms)
  ✔ confirmed or later bookings have their down payment; checked-out stays are fully paid (3.863343ms)
  ✔ no booking has more guests than its unit holds (1.707092ms)
  ✔ re-seeding resets ids, so units are always 1–22 and saved links keep working (511.453226ms)
✔ sample data (npm run seed) (1689.152488ms)
▶ isPhMobile
  ✔ accepts the three ways people write PH mobile numbers (1.155444ms)
  ✔ rejects landlines, short numbers and text (0.182059ms)
  ✔ boundary: normalizes spacing before storing (0.155774ms)
✔ isPhMobile (3.259807ms)
▶ isEmail
  ✔ accepts normal addresses (3.026828ms)
  ✔ rejects missing @ or domain (0.231633ms)
  ✔ boundary: rejects addresses over 254 characters (0.141185ms)
✔ isEmail (4.205817ms)
▶ passwordProblem
  ✔ accepts a password with letters and numbers (2.936705ms)
  ✔ rejects letters-only or numbers-only (0.601287ms)
  ✔ boundary: 7 characters is too short, 8 is enough (0.390105ms)
✔ passwordProblem (4.662123ms)
▶ parseCookies
  ✔ reads cookies from the header (3.201713ms)
  ✔ ignores a malformed cookie instead of throwing (0.426531ms)
  ✔ boundary: empty or missing header gives no cookies (0.119849ms)
✔ parseCookies (4.922148ms)
▶ codes
  ✔ booking references carry the check-in date and avoid look-alike characters (35.306061ms)
  ✔ safeEqual compares secrets (0.335766ms)
  ✔ boundary: different lengths or missing values are never equal (0.10247ms)
✔ codes (35.897064ms)
▶ report helpers
  ✔ counts only the nights of a stay inside the report window (27.523221ms)
  ✔ a stay outside the window counts zero (0.403345ms)
  ✔ boundary: percent of zero capacity is 0, not NaN (0.145713ms)
  ✔ CSV fields are quoted so commas and quotes in names stay in one column (2.801723ms)
  ✔ CSV cells that start like a formula are neutralized (0.101683ms)
✔ report helpers (31.222613ms)
▶ xlsx building blocks
  ✔ column letters (2.189387ms)
  ✔ dates become Excel day numbers (0.275414ms)
  ✔ text is escaped, and characters XML cannot hold are dropped (0.263536ms)
  ✔ CRC-32 matches the standard check value (0.268899ms)
  ✔ zip and unzip round-trip, including UTF-8 names and text (3.929449ms)
✔ xlsx building blocks (8.775511ms)
▶ buildWorkbook
  ✔ has the parts Excel needs (3.383492ms)
  ✔ cells, formulas with their result, and escaped sheet names (3.931825ms)
  ✔ worksheet parts come in the order the format requires (2.310998ms)
  ✔ styles: custom number format, fills and the conditional-format style (1.562077ms)
✔ buildWorkbook (11.639311ms)
ℹ tests 249
ℹ suites 44
ℹ pass 249
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 11540.288569
```

</details>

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
| Tests          | None                                                                      | 249 automated tests + real-browser walkthrough                                                       |
| Documentation  | None                                                                      | This README, architecture page, code comments                                                        |

## Photo credits

The cottage and room photos are **sample photos**: free-licensed pictures of similar huts, gazebos, pavilions and rooms, chosen to show what each unit type is like (a real resort would upload its own). None of them shows Baybay or any real Lingayen resort. They come from Flickr (found through [Openverse](https://openverse.org)) and [Wikimedia Commons](https://commons.wikimedia.org). Each was cropped to 3:2 and saved as WebP in two sizes in [`public/img/units/`](public/img/units/), and each is credited on the unit page under the photo, as its licence asks. Photos under CC BY-SA keep that licence in their cropped form.

| Photo                | Original title                                                                        | By                                                  | Licence                                                             | Where from                                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `nipa-kubo-1`        | nipa hut                                                                              | burgermac                                           | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)           | [source](https://www.flickr.com/photos/8449858@N06/3310860789)                                                                                |
| `nipa-kubo-2`        | Nipa Hut                                                                              | RDCPhotography2014                                  | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)           | [source](https://www.flickr.com/photos/15676440@N05/6188067383)                                                                               |
| `nipa-kubo-3`        | Nature Beach                                                                          | frank mckenna                                       | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)       | [source](https://stocksnap.io/photo/nature-beach-6V9E4KDS5F)                                                                                  |
| `nipa-kubo-4`        | nipa hut                                                                              | burgermac                                           | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)           | [source](https://www.flickr.com/photos/8449858@N06/3310856857)                                                                                |
| `bamboo-cabana-1`    | I Love Nipa Hut                                                                       | Andrew Abogado                                      | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)           | [source](https://www.flickr.com/photos/24071410@N00/4039384505)                                                                               |
| `bamboo-cabana-2`    | I Love Nipa Hut                                                                       | Andrew Abogado                                      | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)           | [source](https://www.flickr.com/photos/24071410@N00/4040122802)                                                                               |
| `bamboo-cabana-3`    | Bahay Kubo                                                                            | Lien Bryan™                                         | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)           | [source](https://www.flickr.com/photos/38132443@N08/8373285606)                                                                               |
| `bamboo-cabana-4`    | Small bamboo hut at Gili Trawangan island Lombok                                      | www.tiket2.com                                      | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)           | [source](https://www.flickr.com/photos/61713368@N07/51894899435)                                                                              |
| `family-gazebo-1`    | Beach Gazebo in Fort Myers Beach                                                      | Beachfront Solutions                                | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/)     | [source](https://www.flickr.com/photos/63057306@N04/5734363632)                                                                               |
| `family-gazebo-2`    | Gazebo                                                                                | Bill Ward's Brickpile                               | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)           | [source](https://www.flickr.com/photos/23501684@N00/1372049442)                                                                               |
| `family-gazebo-3`    | Bahamas Gazebo                                                                        | bryce_edwards                                       | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)           | [source](https://www.flickr.com/photos/98185064@N00/3220575481)                                                                               |
| `family-gazebo-4`    | La Jolla Gazebo                                                                       | bryce_edwards                                       | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)           | [source](https://www.flickr.com/photos/98185064@N00/253114414)                                                                                |
| `barkada-pavilion-1` | Hodges Park picnic shelter                                                            | The Bushranger                                      | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0)      | [source](https://commons.wikimedia.org/wiki/File:Hodges_Park_picnic_shelter.jpg)                                                              |
| `barkada-pavilion-2` | Boulder Beach Picnic Area (a4395731-0563-43c0-aa5c-fd0fa4b542d5)                      | Andrew Cattoir (Lake Mead National Recreation Area) | [Public domain](https://creativecommons.org/publicdomain/mark/1.0/) | [source](<https://commons.wikimedia.org/wiki/File:Boulder_Beach_Picnic_Area_(a4395731-0563-43c0-aa5c-fd0fa4b542d5).jpg>)                      |
| `barkada-pavilion-3` | Butler and Douglas Memorial Park picnic shelter 8                                     | The Bushranger                                      | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0)      | [source](https://commons.wikimedia.org/wiki/File:Butler_and_Douglas_Memorial_Park_picnic_shelter_8.jpg)                                       |
| `barkada-pavilion-4` | Deerfield Island Park - Picnic Shelter - panoramio                                    | MikesMegapixels                                     | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0)            | [source](https://commons.wikimedia.org/wiki/File:Deerfield_Island_Park_-_Picnic_Shelter_-_panoramio.jpg)                                      |
| `seaview-double-1`   | Thiranagama Sri Lanka Riff Hotel 5-star resort Suite bedroom                          | Xandrium                                            | [CC0](https://creativecommons.org/publicdomain/zero/1.0/)           | [source](https://commons.wikimedia.org/wiki/File:Thiranagama_Sri_Lanka_Riff_Hotel_5-star_resort_Suite_bedroom.jpg)                            |
| `seaview-double-2`   | Thiranagama Sri Lanka Riff Hotel 5-star resort Presidential Suite view                | Xandrium                                            | [CC0](https://creativecommons.org/publicdomain/zero/1.0/)           | [source](https://commons.wikimedia.org/wiki/File:Thiranagama_Sri_Lanka_Riff_Hotel_5-star_resort_Presidential_Suite_view.jpg)                  |
| `seaview-double-3`   | Hotel bedroom windows (Unsplash)                                                      | Markus Spiske                                       | [CC0](https://creativecommons.org/publicdomain/zero/1.0/)           | [source](<https://commons.wikimedia.org/wiki/File:Hotel_bedroom_windows_(Unsplash).jpg>)                                                      |
| `seaview-double-4`   | Bed in a room of the Dream Square Resort, Bangladesh                                  | Kryesmin                                            | [CC0](https://creativecommons.org/publicdomain/zero/1.0/)           | [source](https://commons.wikimedia.org/wiki/File:Bed_in_a_room_of_the_Dream_Square_Resort,_Bangladesh.jpg)                                    |
| `family-room-1`      | Hakodate Kokusai Hotel Premium Twin bedroom 20201017-001                              | J o                                                 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0)      | [source](https://commons.wikimedia.org/wiki/File:Hakodate_Kokusai_Hotel_Premium_Twin_bedroom_20201017-001.jpg)                                |
| `family-room-2`      | Lake Bedroom Guatemala 2018                                                           | jjmusgrove                                          | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0)            | [source](https://commons.wikimedia.org/wiki/File:Lake_Bedroom_Guatemala_2018.jpg)                                                             |
| `family-room-3`      | Hotel Edit Yokohama Single bedroom 20190714-001                                       | J o                                                 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0)      | [source](https://commons.wikimedia.org/wiki/File:Hotel_Edit_Yokohama_Single_bedroom_20190714-001.jpg)                                         |
| `family-room-4`      | Antigua Guatemala - Fine Hotel Bedroom                                                | jjmusgrove                                          | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0)            | [source](https://commons.wikimedia.org/wiki/File:Antigua_Guatemala_-_Fine_Hotel_Bedroom.jpg)                                                  |
| `gulf-suite-1`       | Canopy bed of Khan Pool Suite in Amantaka luxury Resort & Hotel in Luang Prabang Laos | Basile Morin                                        | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0)      | [source](https://commons.wikimedia.org/wiki/File:Canopy_bed_of_Khan_Pool_Suite_in_Amantaka_luxury_Resort_%26_Hotel_in_Luang_Prabang_Laos.jpg) |
| `gulf-suite-2`       | Lobby lounge of Amantaka Suite Amantaka luxury Resort & Hotel Luang Prabang Laos      | Basile Morin                                        | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0)      | [source](https://commons.wikimedia.org/wiki/File:Lobby_lounge_of_Amantaka_Suite_Amantaka_luxury_Resort_%26_Hotel_Luang_Prabang_Laos.jpg)      |
| `gulf-suite-3`       | Hotel-suite-living-room                                                               | Derek Jensen (Tysto)                                | [Public domain](https://creativecommons.org/publicdomain/mark/1.0/) | [source](https://commons.wikimedia.org/wiki/File:Hotel-suite-living-room.jpg)                                                                 |
| `gulf-suite-4`       | Bathtub of Khan Pool Suite in Amantaka luxury Resort & Hotel in Luang Prabang Laos    | Basile Morin                                        | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0)      | [source](https://commons.wikimedia.org/wiki/File:Bathtub_of_Khan_Pool_Suite_in_Amantaka_luxury_Resort_%26_Hotel_in_Luang_Prabang_Laos.jpg)    |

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
