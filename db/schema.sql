CREATE TABLE IF NOT EXISTS users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE NOT NULL, password_hash text NOT NULL,
 role text NOT NULL DEFAULT 'customer' CHECK(role IN ('customer','admin')), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL, venue text NOT NULL, starts_at timestamptz NOT NULL,
 description text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS holds (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id), event_id uuid NOT NULL REFERENCES events(id),
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','expired','cancelled','booked')),
 expires_at timestamptz NOT NULL, total_paise integer NOT NULL CHECK(total_paise>0), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS seats (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL REFERENCES events(id), label text NOT NULL,
 price_paise integer NOT NULL CHECK(price_paise>0), status text NOT NULL DEFAULT 'available' CHECK(status IN ('available','held','booked')),
 hold_id uuid REFERENCES holds(id), hold_until timestamptz, UNIQUE(event_id,label),
 CHECK ((status='held' AND hold_id IS NOT NULL AND hold_until IS NOT NULL) OR (status='available' AND hold_id IS NULL AND hold_until IS NULL) OR (status='booked' AND hold_id IS NOT NULL AND hold_until IS NULL))
);
CREATE TABLE IF NOT EXISTS hold_seats (
 hold_id uuid NOT NULL REFERENCES holds(id), seat_id uuid NOT NULL REFERENCES seats(id), price_paise integer NOT NULL CHECK(price_paise>0), PRIMARY KEY(hold_id,seat_id)
);
CREATE TABLE IF NOT EXISTS payments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), hold_id uuid UNIQUE NOT NULL REFERENCES holds(id), user_id uuid NOT NULL REFERENCES users(id),
 idempotency_key text NOT NULL, amount_paise integer NOT NULL CHECK(amount_paise>0),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','succeeded','refund_required')),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,idempotency_key)
);
CREATE TABLE IF NOT EXISTS payment_events (
 event_id text PRIMARY KEY, payment_id uuid NOT NULL REFERENCES payments(id), received_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS bookings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), hold_id uuid UNIQUE NOT NULL REFERENCES holds(id), payment_id uuid UNIQUE NOT NULL REFERENCES payments(id),
 user_id uuid NOT NULL REFERENCES users(id), event_id uuid NOT NULL REFERENCES events(id), total_paise integer NOT NULL CHECK(total_paise>0), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS tickets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), booking_id uuid NOT NULL REFERENCES bookings(id), seat_id uuid UNIQUE NOT NULL REFERENCES seats(id),
 scanned_at timestamptz, scanned_by uuid REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS holds_expiry_idx ON holds(expires_at) WHERE status='active';
CREATE INDEX IF NOT EXISTS seats_hold_idx ON seats(hold_id);
CREATE INDEX IF NOT EXISTS bookings_user_idx ON bookings(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS events_starts_idx ON events(starts_at);
