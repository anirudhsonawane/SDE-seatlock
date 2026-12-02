[![CI](https://github.com/anirudhsonawane/SDE-seatlock/actions/workflows/ci.yml/badge.svg)](https://github.com/anirudhsonawane/SDE-seatlock/actions/workflows/ci.yml)
# Seatlock

### High-Concurrency Ticket Booking System

Seatlock is a full-stack ticket booking platform designed
to handle concurrent seat reservations while maintaining
transactional consistency and preventing double bookings.

Built with a focus on backend engineering, database
transactions, concurrency control and system design.

## Technology Stack

![Next.js](https://img.shields.io/badge/Next.js-black?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?logo=react)
![Node.js](https://img.shields.io/badge/Node.js-339933?logo=node.js&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-DC382D?logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-2088FF?logo=githubactions&logoColor=white)

## Overview

Traditional booking systems can encounter race conditions
when multiple users attempt to reserve the same seat.

Seatlock addresses this problem using PostgreSQL
transactions, row-level locking and temporary seat
reservations to maintain consistent booking state.

## Key Features

### Customer

- User registration and authentication
- Event discovery
- Interactive seat selection
- Temporary seat reservations
- Checkout and simulated payments
- Booking confirmation
- Unique QR-based digital tickets
- Personal booking history

### Administrator

- Event creation and management
- Seat inventory management
- Booking statistics
- Revenue analytics
- QR ticket verification
- Duplicate ticket validation prevention

### Backend Engineering

- PostgreSQL row-level locking
- Atomic database transactions
- Race condition prevention
- Idempotent payment processing
- Reservation expiry management
- Redis-backed API rate limiting
- Background expiry worker
- Server-side input validation
- Role-based access control

## System Architecture

```mermaid
flowchart TD
    A[Customer Interface] --> C[Next.js API Layer]
    B[Admin Dashboard] --> C
    C --> D[Authentication]
    C --> E[Booking Engine]
    C --> F[Payment Engine]
    C --> G[Ticket Verification]
    D --> H[(PostgreSQL)]
    E --> H
    F --> H
    G --> H
    C --> I[(Redis)]
    J[Expiry Worker] --> H
    J --> I
```

The application follows a modular monolith architecture,
with PostgreSQL acting as the authoritative source of
booking state.

## Concurrency Control

When multiple customers attempt to reserve the same seat,
Seatlock uses pessimistic database locking to serialize
competing transactions.

```sql
SELECT *
FROM seats
WHERE id = $1
FOR UPDATE;
```

The booking engine validates seat availability inside
a database transaction before creating a reservation.

This approach is designed to ensure that only one
customer can successfully reserve a particular seat.

## Booking Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Available
    Available --> Reserved: Customer selects seat
    Reserved --> Booked: Payment confirmed
    Reserved --> Available: Reservation expired
    Booked --> Used: QR ticket verified
```

Temporary reservations expire after five minutes if
payment is not completed.

## Project Structure

```text
seatlock/
├── app/
│   ├── api/
│   ├── page.tsx
│   ├── layout.tsx
│   └── globals.css
├── lib/
│   ├── booking.ts
│   ├── core.ts
│   ├── db.ts
│   └── redis.ts
├── db/
│   └── schema.sql
├── scripts/
│   ├── init.mjs
│   ├── worker.ts
│   └── load.mjs
├── tests/
│   ├── unit.test.ts
│   └── integration.test.ts
├── .github/workflows/
├── Dockerfile
├── compose.yaml
├── API.md
├── SECURITY.md
└── README.md
```

## Getting Started

### Prerequisites

- Git
- Docker Desktop
- Docker Compose

### Installation

Clone the repository and navigate to its directory.

```bash
git clone https://github.com/YOUR_USERNAME/seatlock.git
cd seatlock
```

Build and start the application:

```bash
docker compose up --build
```

Open the application at:

http://localhost:3000

### Start Application

```bash
docker compose up -d
```

### Stop Application

```bash
docker compose down
```

## Demo Credentials

### Customer

Email: demo@seatlock.test

Password: DemoPass123!

### Administrator

Email: admin@seatlock.test

Password: DemoPass123!

These credentials are intended for local demonstration
purposes only.

## Testing

The project includes unit tests, database integration
tests and a concurrent HTTP load-testing script.

Test scenarios include:

- Simultaneous seat reservation requests
- Overlapping seat reservations
- Expired reservation handling
- Duplicate payment callbacks
- Concurrent QR ticket validation

### Concurrency Benchmark

With the application running:

```bash
CLIENTS=50 node scripts/load.mjs
```

Expected acceptance criteria for 50 independent clients
competing for a single available seat:

| Metric | Expected Result |
|--------|-----------------|
| Concurrent clients | 50 |
| Successful reservations | 1 |
| Rejected reservations | 49 |
| Duplicate reservations | 0 |

These are expected test outcomes, not measured
production performance results.

## Software Engineering Concepts

- ACID transactions
- Database normalization
- Pessimistic locking
- Race condition handling
- Idempotency
- REST API design
- Background job processing
- Authentication and authorization
- API rate limiting
- Containerization
- Continuous integration
- Integration and load testing

## Documentation

- [API Documentation](API.md)
- [Security Documentation](SECURITY.md)
- [Database Schema](db/schema.sql)

## Future Enhancements

- [ ] Real payment gateway integration
- [ ] Customer-wise admin booking management
- [ ] Cancellation and refund management
- [ ] Real-time seat availability using WebSockets
- [ ] Email ticket delivery
- [ ] Camera-based QR scanner
- [ ] Virtual waiting room for high-demand events
- [ ] Cloud deployment
- [ ] Observability and performance dashboards

## Project Status

Portfolio-grade software engineering project.
Payments are simulated. Production deployment requires
further security reviews and performance validation.

## Author

Anirudh

Software Development | Full Stack Engineering |
Backend Engineering | System Design
