# REST API

Base URL: `http://localhost:3000/api`. JSON responses; errors are `{ "error": "message" }`. Authenticated requests use the HTTP-only `seatlock_session` cookie. All browser POST routes except the signed webhook require an Origin header matching `APP_ORIGIN`. Cookies and local demo secrets are not production credentials.

| Method | Path | Access | Body / response |
|---|---|---|---|
| GET | /health | Public | DB readiness |
| GET | /events | Public | Upcoming events |
| GET | /events/:id/seats | Public | Seat ID, label, price, effective status |
| POST | /register | Public | `{email,password}`; customer session |
| POST | /login | Public | `{email,password}`; session |
| POST | /logout | Auth context | `{}`; clear cookie |
| GET | /me | Customer/admin | Current profile |
| GET | /holds/active | Customer/admin | Active hold or null |
| POST | /holds | Customer/admin | `{eventId,seatIds}`; 201 hold |
| POST | /holds/:id/cancel | Owner | `{}`; resulting status |
| POST | /payments | Owner | `{holdId}` and `Idempotency-Key` header; payment |
| POST | /payments/:id/simulate | Owner + demo enabled | `{}`; confirmation status and bookingId |
| POST | /webhooks/payment | Valid HMAC signature | `{type,eventId,paymentId,amountPaise}` |
| GET | /bookings | Owner | Booking list |
| GET | /bookings/:id/tickets | Owner | Signed token, QR data URL, scan status |
| GET | /admin/stats | Admin | Inventory and simulated revenue |
| POST | /admin/events | Admin | `{title,venue,startsAt,rows,columns,pricePaise}` |
| POST | /admin/scan | Admin | `{eventId,token}`; accepted or already_scanned |

Examples (use actual returned UUIDs):

```bash
BASE=http://localhost:3000
curl -s -c cookies.txt -H "Origin: $BASE" -H 'Content-Type: application/json' \
  -d '{"email":"demo@seatlock.test","password":"DemoPass123!"}' "$BASE/api/login"
curl -s "$BASE/api/events"
curl -s "$BASE/api/events/$EVENT_ID/seats"
curl -s -b cookies.txt -H "Origin: $BASE" -H 'Content-Type: application/json' \
  -d "{\"eventId\":\"$EVENT_ID\",\"seatIds\":[\"$SEAT_ID\"]}" "$BASE/api/holds"
curl -s -b cookies.txt -H "Origin: $BASE" -H 'Content-Type: application/json' \
  -H "Idempotency-Key: checkout-$HOLD_ID" -d "{\"holdId\":\"$HOLD_ID\"}" "$BASE/api/payments"
curl -s -b cookies.txt -H "Origin: $BASE" -H 'Content-Type: application/json' \
  -d '{}' "$BASE/api/payments/$PAYMENT_ID/simulate"
```

## Signed webhook

`x-webhook-timestamp`: Unix epoch seconds, within 5 minutes of server clock. `x-webhook-signature`: lowercase hex HMAC-SHA256 of `timestamp + '.' + raw request body`, using `WEBHOOK_SECRET`. Example using Node:

```js
import { createHmac, randomUUID } from 'node:crypto';
const timestamp = String(Math.floor(Date.now() / 1000));
const body = JSON.stringify({type:'payment.succeeded',eventId:randomUUID(),paymentId:process.env.PAYMENT_ID,amountPaise:Number(process.env.AMOUNT_PAISE)});
const signature = createHmac('sha256',process.env.WEBHOOK_SECRET).update(`${timestamp}.${body}`).digest('hex');
const r = await fetch('http://localhost:3000/api/webhooks/payment',{method:'POST',headers:{'Content-Type':'application/json','x-webhook-timestamp':timestamp,'x-webhook-signature':signature},body});
console.log(r.status,await r.json());
```

This is a demo provider protocol, not a Razorpay/Stripe integration. Duplicate event IDs return the existing outcome for the same payment; reuse for another payment fails. Multiple event IDs for a succeeded payment do not issue new tickets.

## Status codes

200 success, 201 created (including repeat payment initialization), 400 malformed input/amount mismatch, 401 invalid credentials/session/signature, 403 role/origin/demo restriction, 404 not found, 409 seat/hold/idempotency conflict, 413 oversized request, 429 rate limit, 500 unexpected failure, 503 transient DB contention. `refund_required` is a successful processing outcome indicating a late payment, not an actual refund. A duplicate scan is HTTP 200 with status `already_scanned`.
