# Panda Bistro

A pickup-only prototype with the photographed restaurant menu, a simulated phone verification
step, and a kitchen screen that updates without staff acknowledgment.

## Try it locally

Run `node server.cjs` from the project directory to serve the pages and menu API.
Open `http://127.0.0.1:4173/` and `http://127.0.0.1:4173/staff.html` in two
tabs of the same browser profile. Enable sound in the kitchen tab once, then
place a customer order using the sample number `(609) 555-0142` and the
on-screen code. The customer should see an order number and a pickup estimate
of about 15 minutes. The kitchen should see a ticket and hear up to five chimes.

Menu edits are saved to the local server and shared across browser profiles
connected to it. An open customer menu refreshes every few seconds. Orders
and the pause switch are stored in the browser. This prototype uses
prices transcribed from the supplied menu photos, an always-open schedule unless paused, and pay at pickup. It
does not store phone numbers, send texts, or support separate devices. The
staff screen and menu editor require a six-digit PIN. Set `PANDA_STAFF_PIN`
or put the PIN in the ignored `.panda-staff-pin` file in the project root.
The local preview uses HTTP on loopback. Staff sessions expire after eight hours
or when the server restarts.

## Deploy on Vercel

Menu entries are maintained in `regular-menu.json`, `second-menu-page.json`, and
`lunch-menu.json`. Run `node build-menu.cjs` after editing them to refresh the
browser defaults in `public/menu-data.js`; Vercel also runs this during its build.
Sizes and noodle/filling options have distinct entries so cart prices remain
unambiguous. Existing menus saved through Staff remain authoritative over defaults.

Import this repository with the repository root as the project directory. The
included Vercel configuration serves `public` and sends the staff pages, staff
login, and menu API to a Node.js function.

For the prototype, set a six-digit `PANDA_STAFF_PIN` in Production and
redeploy. The build generates a private signing key for staff cookies.
Without a signing key override, redeploying signs staff out. Login attempts
are limited per running instance in this mode.

`PANDA_STAFF_PASSPHRASE` also enables staff sign-in without Redis. Use a randomly
generated password of 24 to 128 characters. Set it in the Vercel Production
environment and redeploy. Changing the password invalidates existing signed
sessions. Without Redis, update the hosted menu through Git and redeploy.

For staff menu editing, connect an Upstash Redis database to the project. Set
`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, and a six-digit
`PANDA_STAFF_PIN` in the Vercel environment, then deploy. Vercel stores staff
sessions, login attempts, and menu edits in Redis. Without these settings the
public menu can serve its defaults and staff sign-in stays unavailable.

Staff can publish or clear the website announcement from the staff dashboard.
On Vercel, publishing uses the same Upstash Redis connection as the hosted menu.
The local server stores the announcement in `.panda-announcement.json`.
