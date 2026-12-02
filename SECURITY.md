# Security boundaries and remaining production work

Seatlock is a local engineering demonstration. Do not expose this Compose deployment to the public internet.

Implemented: parameterized SQL, server-side role/ownership checks, scrypt salted password hashing, expiring signed HTTP-only cookies, exact-origin checks for browser writes, HMAC webhook authenticity with bounded timestamp, input bounds, database constraints, best-effort Redis rate limiting, no card-data collection, signed QR tokens and atomic single-use admission.

Before production:
- Generate separate high-entropy secrets, remove all seeded users/demo credentials, disable demo payments, require TLS, rotate secrets and introduce revocable sessions. The current logout clears only the local cookie; stolen tokens remain valid until expiry. Secret rotation invalidates sessions and existing ticket signatures.
- Integrate a real provider with verified provider signatures, durable webhook inbox/outbox, retries, refund execution and reconciliation. No real payment or refund occurs today.
- Add verified email/password recovery, MFA for admins, IP/device and distributed edge rate limits, abuse protection, request-body limits at the reverse proxy, security headers, monitoring and audit logs. Redis rate limiting currently fails open. Synchronous scrypt is deliberately simple for the demo; switch to asynchronous password hashing for higher authentication throughput.
- Add a dedicated staff role and event-scoped permissions for gate staff. Current admin can scan all events. QR codes are bearer credentials and should not be shared. There is no native camera scanner; use a keyboard QR reader or copy/paste.
- Add migrations, backups, restore drills, deployment-specific pooling, integration/browser tests in CI, dependency auditing and a committed lockfile. Add pagination for large event and booking inventories and consider caching or push updates at scale.
- Verify load and stress results on target hardware. The source contains tests, but no claim of production-grade throughput or security audit is made.
