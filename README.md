# ROMS — Restaurant Order Management System

Restaurant operations app (Front Desk, Kitchen, Owner, Accounting) with a real Node.js server, SQLite database, staff login, and multi-device live updates (SSE).

## Production readiness (practical)
This version is ready for small restaurant/hotel real use on a single server/LAN/VPS when deployed with HTTPS, changed passwords, and backups.
- Data is stored in server SQLite DB (`data/roms.db`), not browser localStorage.
- Staff access uses server-side sessions (HTTP-only cookie) and role checks.
- Front Desk/Kitchen/Owner/Accounting sync live across devices via server events.
- Customer self-order works from `/#customer` and posts to server.

Still recommended before high-volume/public rollout: managed backups, dedicated auth/user management UI, audit logs, payment gateway reconciliation, VAT/service-charge rules, and monitoring.

## Demo accounts
| Role | Username | Password |
|---|---|---|
| Front Desk | `frontdesk` | `1234` |
| Kitchen | `kitchen` | `1234` |
| Owner | `owner` | `1234` |
| Accountant | `accountant` | `1234` |

## Run (real server mode)
Requires Node.js 20+.

```bash
cd /Users/sagarthapa/Documents/orderQ
npm start
```

Open: http://localhost:8080  
Staff login: `frontdesk` / `1234` (change before real use)  
Customer self-order: http://localhost:8080/#customer

Development auto-restart:
```bash
npm run dev
```

## Deploy (production)
1. Host on a small VPS/LAN server (Node.js 20+).
2. Run with a process manager:
   ```bash
   npm install
   PORT=8080 DB_PATH=/var/lib/roms/roms.db node server.js
   ```
3. Put behind HTTPS reverse proxy (Nginx/Caddy) and forward `X-Forwarded-Proto: https`.
4. Back up `DB_PATH` regularly (SQLite file).
5. Change default passwords after first login (sidebar → Change password).

Do not deploy as static-only hosting: API + DB are required.

## Key workflows
### Customer self-order
- Open `http://localhost:8080/#customer` (or use “Order as Customer” on login / “Customer self-order link” in Front Desk).
- Customer selects branch, browses menu, adds items, enters name/phone, chooses Dine-in/Takeaway/Delivery and payment.
- Placed orders are saved as normal orders (`[Self-order]` note) and appear live in Front Desk/Kitchen/Owner/Accounting.
- Customer page shows live status updates for the placed order.

### Front Desk (product-ready POS flow)
- Branch/day metrics (orders, collected, unpaid/active, cart count) with live operations snapshot.
- Menu search + category filters + quick-add tiles.
- Customer search/select/change; new customer creation with duplicate-phone guard.
- Order type, table/ref, priority (Normal/Rush), branch, kitchen note, per-item notes.
- Cart qty controls, discount, cash received/change, live totals, hold/resume/discard drafts.
- Send as Cash/Online paid, or send unpaid to kitchen; printable receipt with discount/received/change.
- Recent orders with quick mark-paid/receipt, customer self-order link, and live sync to all roles.

### Kitchen (ready for service)
- Branch-scoped live board: New → Preparing → Ready → Completed.
- Oldest-first queue, ticket age badges (15+ min highlighted).
- Search by ticket/customer/phone/item/note.
- Ticket details: items, qty, note, payment state, total, print.
- Status action advances ticket with immediate local update.

### Owner / Accounting
- Revenue, cash/online split, expenses, estimated profit, branch comparison.
- Transactions table, mark unpaid orders paid, CSV export, expense capture.

## Data & operations
- Persistence: browser `localStorage` (versioned schema, normalized on load).
- Session: browser `sessionStorage`.
- Reset: in-app “Reset demo data” restores seeded demo state.
- Offline: service worker caches app shell for offline load after first visit.
- Backup: use browser profile backup or export CSV for transactions (full JSON backup/restore can be added with backend migration).

## Project structure
```text
.
├── index.html
├── styles.css
├── app.js                 # module entrypoint
├── sw.js                  # service worker (offline app shell)
├── manifest.webmanifest
├── icons/
└── src/
    ├── app.js             # UI/controllers
    ├── config.js          # roles/routes/status/constants
    ├── store.js           # storage/session/schema normalization
    ├── seed.js            # demo seed data
    ├── ui.js              # modal/toast helpers
    ├── utils.js           # formatting/escaping helpers
    └── services/
        └── orderService.js # order domain logic/metrics
```

## Production readiness checklist (next step)
- Backend: API + Postgres/MySQL, migrations, server-side validation.
- Auth: real identity provider, hashed passwords, RBAC/permissions, session expiry.
- Multi-device: real-time sync (WebSocket/SSE), conflict handling, idempotent order IDs.
- Reliability: backups, audit trail, observability, error reporting.
- Commerce: payment gateway reconciliation, taxes/discounts/service charges, invoice numbering.
- Security: HTTPS-only, CSP, rate limiting, input validation, secrets management.
- QA/CI: automated tests, lint/type checks, release pipeline.
