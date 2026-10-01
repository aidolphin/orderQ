# ROMS PWA Demo

A no-build Restaurant Order Management System PWA demo.

## Demo logins
- Front Desk: `frontdesk` / `1234`
- Kitchen: `kitchen` / `1234`
- Owner: `owner` / `1234`
- Accountant: `accountant` / `1234`

## Run locally
PWA service workers require HTTP/HTTPS. In this folder run one of:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

## Deploy
Upload the contents of this folder to any HTTPS web host (including cPanel public_html). No npm or Node.js is required.

## Demo capabilities
- Role-based login and navigation
- Customer search and customer creation
- Menu/cart/order creation
- Cash, online and unpaid orders
- Kitchen New → Preparing → Ready → Completed workflow
- Printable receipts
- Owner sales metrics and branch comparison
- Accounting transactions, expenses and CSV export
- Multi-branch view and active branch switch
- Browser localStorage persistence
- Offline app shell via service worker
- Installable PWA manifest
- Responsive mobile/desktop interface

## Important production note
This is a functional demo, not a secure production backend. Authentication and restaurant data are stored in the browser. A production version should use a server/database, real authentication, permissions, audit logging, payment integration, synchronized multi-device orders, backups and secure API validation.
