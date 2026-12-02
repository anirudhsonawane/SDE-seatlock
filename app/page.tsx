"use client";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
type Event = {
  id: string;
  title: string;
  venue: string;
  starts_at: string;
  description: string;
};
type Seat = {
  id: string;
  label: string;
  price_paise: number;
  status: "available" | "held" | "booked";
};
type User = { id: string; email: string; role: string };
type Hold = { id: string; expires_at: string; total_paise: number };
type Booking = {
  id: string;
  title: string;
  venue: string;
  starts_at: string;
  total_paise: number;
};
type Ticket = {
  id: string;
  label: string;
  qr: string;
  token: string;
  scanned_at: string | null;
};
type Stats = {
  id: string;
  title: string;
  capacity: number;
  booked: number;
  held: number;
  revenue_paise: number;
};
const money = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(n / 100);
const date = (s: string) =>
  new Date(s).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
async function api<T>(
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  const res = await fetch(
    `/api/${path}`,
    body === undefined
      ? { cache: "no-store" }
      : {
          method: "POST",
          headers: { "Content-Type": "application/json", ...headers },
          body: JSON.stringify(body),
        },
  );
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Request failed");
  return data;
}
export default function Home() {
  const [events, setEvents] = useState<Event[]>([]),
    [event, setEvent] = useState<Event | null>(null),
    [seats, setSeats] = useState<Seat[]>([]),
    [selected, setSelected] = useState<string[]>([]),
    [user, setUser] = useState<User | null>(null),
    [hold, setHold] = useState<Hold | null>(null),
    [view, setView] = useState<"events" | "bookings" | "admin">("events"),
    [bookings, setBookings] = useState<Booking[]>([]),
    [tickets, setTickets] = useState<Ticket[]>([]),
    [ticketBooking, setTicketBooking] = useState(""),
    [stats, setStats] = useState<Stats[]>([]),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [auth, setAuth] = useState<"login" | "register" | null>(null),
    [now, setNow] = useState(Date.now()),
    [scan, setScan] = useState(""),
    [scanEvent, setScanEvent] = useState("");
  const loadEvents = useCallback(
    () =>
      api<Event[]>("events")
        .then(setEvents)
        .catch((e) => setNotice(e.message)),
    [],
  );
  const loadSeats = useCallback(async (id: string) => {
    try {
      const s = await api<Seat[]>(`events/${id}/seats`);
      setSeats(s);
      setSelected((old) =>
        old.filter((x) =>
          s.some((y) => y.id === x && y.status === "available"),
        ),
      );
    } catch (e) {
      setNotice((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void loadEvents();
    api<User>("me")
      .then(async (u) => {
        setUser(u);
        setHold(await api<Hold | null>("holds/active"));
      })
      .catch(() => {});
  }, [loadEvents]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!event || view !== "events") return;
    let cancelled = false;
    const refresh = async () => {
      try {
        const s = await api<Seat[]>(`events/${event.id}/seats`);
        if (cancelled) return;
        setSeats(s);
        setSelected((old) =>
          old.filter((x) =>
            s.some((y) => y.id === x && y.status === "available"),
          ),
        );
      } catch (e) {
        if (!cancelled) setNotice((e as Error).message);
      }
    };
    void refresh();
    const timer = setInterval(refresh, 2500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [event, view]);
  const remaining = hold
    ? Math.max(0, Math.ceil((Date.parse(hold.expires_at) - now) / 1000))
    : 0;
  async function perform(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function openEvent(e: Event) {
    setEvent(e);
    setSeats([]);
    setSelected([]);
    setView("events");
    setNotice("");
  }
  async function openBookings() {
    if (!user) {
      setAuth("login");
      return;
    }
    setView("bookings");
    setTickets([]);
    setTicketBooking("");
    await perform(async () => setBookings(await api<Booking[]>("bookings")));
  }
  async function openAdmin() {
    setView("admin");
    await perform(async () => setStats(await api<Stats[]>("admin/stats")));
  }
  async function authSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    await perform(async () => {
      setUser(
        await api<User>(auth ?? "login", {
          email: data.get("email"),
          password: data.get("password"),
        }),
      );
      setAuth(null);
      setHold(await api<Hold | null>("holds/active"));
    });
  }
  async function reserve() {
    if (!user) {
      setAuth("login");
      return;
    }
    if (!event) return;
    await perform(async () => {
      try {
        setHold(
          await api<Hold>("holds", { eventId: event.id, seatIds: selected }),
        );
        setSelected([]);
      } finally {
        await loadSeats(event.id);
      }
    });
  }
  async function pay() {
    if (!hold) return;
    await perform(async () => {
      const p = await api<{ id: string }>(
        "payments",
        { holdId: hold.id },
        { "Idempotency-Key": `checkout-${hold.id}` },
      );
      const r = await api<{ status: string; bookingId: string | null }>(
        `payments/${p.id}/simulate`,
        {},
      );
      setHold(null);
      if (r.status !== "succeeded") {
        setNotice("Payment received too late. Refund required (simulation).");
        if (event) await loadSeats(event.id);
        return;
      }
      setBookings(await api<Booking[]>("bookings"));
      setView("bookings");
      setTicketBooking(r.bookingId!);
      setTickets(await api<Ticket[]>(`bookings/${r.bookingId}/tickets`));
      setNotice("Booking confirmed. Your tickets are ready.");
    });
  }
  async function cancel() {
    if (!hold) return;
    await perform(async () => {
      await api(`holds/${hold.id}/cancel`, {});
      setHold(null);
      if (event) await loadSeats(event.id);
    });
  }
  const chosen = seats.filter((s) => selected.includes(s.id));
  const grouped = Object.entries(
    seats.reduce<Record<string, Seat[]>>((a, s) => {
      (a[s.label[0]] ??= []).push(s);
      return a;
    }, {}),
  );
  return (
    <>
      <header>
        <button
          className="brand"
          onClick={() => {
            setView("events");
            setEvent(null);
          }}
        >
          seatlock<span>.</span>
        </button>
        <nav>
          <button
            onClick={() => {
              setView("events");
              setEvent(null);
            }}
          >
            Explore
          </button>
          <button onClick={openBookings}>My tickets</button>
          {user?.role === "admin" && <button onClick={openAdmin}>Admin</button>}
          {user ? (
            <button
              className="outline"
              disabled={busy}
              onClick={() =>
                perform(async () => {
                  await api("logout", {});
                  setUser(null);
                  setHold(null);
                  setTickets([]);
                  setBookings([]);
                  setView("events");
                })
              }
            >
              Sign out
            </button>
          ) : (
            <button className="outline" onClick={() => setAuth("login")}>
              Sign in
            </button>
          )}
        </nav>
      </header>
      <main>
        {notice && (
          <div className="notice" role="status">
            {notice}
            <button onClick={() => setNotice("")} aria-label="Dismiss notice">
              ×
            </button>
          </div>
        )}
        {hold && (
          <aside className="holdbar">
            <div>
              <b>{remaining ? "Seats reserved" : "Reservation expired"}</b>
              <small>
                {money(hold.total_paise)} · {Math.floor(remaining / 60)}:
                {String(remaining % 60).padStart(2, "0")} remaining
              </small>
            </div>
            <button disabled={busy} onClick={cancel}>
              {remaining ? "Cancel" : "Dismiss"}
            </button>
            <button
              className="primary"
              disabled={busy || !remaining}
              onClick={pay}
            >
              Simulate payment
            </button>
          </aside>
        )}
        {view === "events" && !event && (
          <>
            <section className="hero">
              <div className="eyebrow">THE LIVE EXPERIENCE / 001</div>
              <h1>
                Be there<span>.</span>
                <br />
                Lock it in.
              </h1>
              <p>
                Find your next unforgettable moment. Real-time seat
                availability, secure reservations and instant digital tickets.
              </p>
              <div className="herofoot">
                <span>01 — DISCOVER</span>
                <span>02 — RESERVE</span>
                <span>03 — EXPERIENCE</span>
              </div>
            </section>
            <div className="sectionhead">
              <h2>Upcoming events</h2>
              <span>{events.length} LIVE EVENTS</span>
            </div>
            <div className="eventgrid">
              {events.map((e, i) => (
                <article key={e.id} className="eventcard">
                  <div className={`poster poster${i % 3}`}>
                    <span>SEATLOCK / LIVE</span>
                    <strong>{e.title}</strong>
                    <span>
                      0{i + 1} / {new Date(e.starts_at).getFullYear()}
                    </span>
                  </div>
                  <div className="eventbody">
                    <h3>{e.title}</h3>
                    <p>
                      {e.venue} · {date(e.starts_at)}
                    </p>
                    <p>{e.description}</p>
                    <button className="primary" onClick={() => openEvent(e)}>
                      Select seats →
                    </button>
                  </div>
                </article>
              ))}
            </div>
            {!events.length && (
              <p>
                No upcoming events. Initialize demo data or create an event as
                admin.
              </p>
            )}
          </>
        )}
        {view === "events" && event && (
          <>
            <button
              className="back"
              onClick={() => {
                setEvent(null);
                setSelected([]);
              }}
            >
              ← All events
            </button>
            <div className="sectionhead">
              <div>
                <h2>{event.title}</h2>
                <p>
                  {event.venue} · {date(event.starts_at)}
                </p>
              </div>
              <span>LIVE SEAT MAP</span>
            </div>
            <div className="bookinglayout">
              <section className="seatpanel">
                <div className="stage">STAGE</div>
                <div className="legend">
                  <span>
                    <i className="available" /> Available
                  </span>
                  <span>
                    <i className="selected" /> Selected
                  </span>
                  <span>
                    <i className="held" /> Held
                  </span>
                  <span>
                    <i className="booked" /> Booked
                  </span>
                </div>
                <div className="seatmap">
                  {grouped.map(([row, list]) => (
                    <div className="seatrow" key={row}>
                      <b>{row}</b>
                      {list.map((s) => (
                        <button
                          key={s.id}
                          title={`${s.label} · ${money(s.price_paise)} · ${s.status}`}
                          aria-label={`Seat ${s.label}, ${money(s.price_paise)}, ${s.status}`}
                          aria-pressed={selected.includes(s.id)}
                          className={`seat ${selected.includes(s.id) ? "selected" : s.status}`}
                          disabled={s.status !== "available" || !!hold}
                          onClick={() =>
                            setSelected((prev) =>
                              prev.includes(s.id)
                                ? prev.filter((x) => x !== s.id)
                                : prev.length < 8
                                  ? [...prev, s.id]
                                  : prev,
                            )
                          }
                        >
                          {s.label.slice(1)}
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              </section>
              <aside className="summary">
                <h3>Your selection</h3>
                <p>Choose up to 8 seats.</p>
                {chosen.map((s) => (
                  <div className="line" key={s.id}>
                    <span>{s.label}</span>
                    <b>{money(s.price_paise)}</b>
                  </div>
                ))}
                <div className="line total">
                  <span>Total</span>
                  <b>{money(chosen.reduce((n, s) => n + s.price_paise, 0))}</b>
                </div>
                <button
                  className="primary full"
                  disabled={!chosen.length || busy || !!hold}
                  onClick={reserve}
                >
                  Reserve for 5 min →
                </button>
                <small>Availability is verified again when you reserve.</small>
              </aside>
            </div>
          </>
        )}
        {view === "bookings" && (
          <>
            <div className="sectionhead">
              <h2>My tickets</h2>
              <span>YOUR LIVE EXPERIENCES</span>
            </div>
            {!bookings.length && <p>No bookings yet.</p>}
            <div className="bookinglist">
              {bookings.map((b) => (
                <article className="summary" key={b.id}>
                  <h3>{b.title}</h3>
                  <p>
                    {b.venue} · {date(b.starts_at)}
                  </p>
                  <div className="line">
                    <b>{money(b.total_paise)}</b>
                    <button
                      className="outline"
                      disabled={busy}
                      onClick={() =>
                        perform(async () => {
                          setTickets([]);
                          setTicketBooking(b.id);
                          setTickets(
                            await api<Ticket[]>(`bookings/${b.id}/tickets`),
                          );
                        })
                      }
                    >
                      View tickets
                    </button>
                  </div>
                  {ticketBooking === b.id && (
                    <div className="tickets">
                      {tickets.map((t) => (
                        <div className="ticket" key={t.id}>
                          <img
                            src={t.qr}
                            alt={`Ticket QR for seat ${t.label}`}
                            width={150}
                            height={150}
                          />
                          <strong>Seat {t.label}</strong>
                          <small>{t.scanned_at ? "Used" : "Valid"}</small>
                          <button
                            onClick={() =>
                              navigator.clipboard
                                .writeText(t.token)
                                .then(() => setNotice("Ticket code copied"))
                                .catch(() => setNotice("Clipboard unavailable"))
                            }
                          >
                            Copy code
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          </>
        )}
        {view === "admin" && (
          <>
            <div className="sectionhead">
              <h2>Operations</h2>
              <button className="outline" onClick={openAdmin}>
                Refresh
              </button>
            </div>
            <div className="stats">
              {stats.map((s) => (
                <article className="summary" key={s.id}>
                  <h3>{s.title}</h3>
                  <div className="line">
                    <span>Booked / capacity</span>
                    <b>
                      {s.booked} / {s.capacity}
                    </b>
                  </div>
                  <div className="line">
                    <span>Held</span>
                    <b>{s.held}</b>
                  </div>
                  <div className="line">
                    <span>Revenue</span>
                    <b>{money(s.revenue_paise)}</b>
                  </div>
                </article>
              ))}
            </div>
            <div className="bookinglayout">
              <form
                className="summary"
                onSubmit={(e) => {
                  e.preventDefault();
                  void perform(async () => {
                    const r = await api<{ status: string }>("admin/scan", {
                      token: scan.trim(),
                      eventId: scanEvent,
                    });
                    setNotice(
                      r.status === "accepted"
                        ? "Ticket accepted"
                        : "Ticket already scanned",
                    );
                    setScan("");
                  });
                }}
              >
                <h3>Validate entry</h3>
                <label>
                  Event
                  <select
                    required
                    value={scanEvent}
                    onChange={(e) => setScanEvent(e.target.value)}
                  >
                    <option value="">Choose event</option>
                    {events.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  QR token
                  <input
                    required
                    value={scan}
                    onChange={(e) => setScan(e.target.value)}
                    placeholder="Paste or scan using a keyboard QR reader"
                  />
                </label>
                <button className="primary full" disabled={busy}>
                  Validate ticket
                </button>
              </form>
              <form
                className="summary"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  void perform(async () => {
                    await api("admin/events", {
                      title: f.get("title"),
                      venue: f.get("venue"),
                      startsAt: new Date(String(f.get("date"))).toISOString(),
                      rows: Number(f.get("rows")),
                      columns: Number(f.get("cols")),
                      pricePaise: Math.round(Number(f.get("price")) * 100),
                    });
                    await loadEvents();
                    setStats(await api<Stats[]>("admin/stats"));
                    setNotice("Event created");
                  });
                }}
              >
                <h3>Create event</h3>
                <label>
                  Event title
                  <input name="title" required maxLength={120} />
                </label>
                <label>
                  Venue
                  <input name="venue" required maxLength={120} />
                </label>
                <label>
                  Start time
                  <input name="date" type="datetime-local" required />
                </label>
                <label>
                  Rows
                  <input
                    name="rows"
                    type="number"
                    min="1"
                    max="26"
                    defaultValue="8"
                    required
                  />
                </label>
                <label>
                  Seats per row
                  <input
                    name="cols"
                    type="number"
                    min="1"
                    max="40"
                    defaultValue="12"
                    required
                  />
                </label>
                <label>
                  Seat price (INR)
                  <input
                    name="price"
                    type="number"
                    min="1"
                    max="100000"
                    step="0.01"
                    defaultValue="999"
                    required
                  />
                </label>
                <button className="primary full" disabled={busy}>
                  Create event
                </button>
              </form>
            </div>
          </>
        )}
      </main>
      <footer>
        <b>seatlock.</b>
        <span>SDE PORTFOLIO PROJECT / SIMULATED PAYMENTS ONLY</span>
      </footer>
      {auth && (
        <div
          className="modal"
          role="dialog"
          aria-modal="true"
          aria-label="Authentication"
        >
          <form className="summary auth" onSubmit={authSubmit}>
            <div className="line">
              <h2>{auth === "login" ? "Sign in" : "Create account"}</h2>
              <button type="button" onClick={() => setAuth(null)}>
                ×
              </button>
            </div>
            <label>
              Email
              <input name="email" type="email" required autoComplete="email" />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                minLength={8}
                required
                autoComplete={
                  auth === "login" ? "current-password" : "new-password"
                }
              />
            </label>
            {notice && <p role="alert">{notice}</p>}
            <button className="primary full" disabled={busy}>
              {auth === "login" ? "Sign in" : "Register"}
            </button>
            <button
              type="button"
              onClick={() => setAuth(auth === "login" ? "register" : "login")}
            >
              {auth === "login"
                ? "New here? Create account"
                : "Already registered? Sign in"}
            </button>
            <small>Demo: demo@seatlock.test / DemoPass123!</small>
          </form>
        </div>
      )}
    </>
  );
}
