# Reservation API

A small REST API for creating, listing, and cancelling reservations. It prevents overlapping reservations for the same resource and uses PostgreSQL for persistence.

## Tech Stack

- Node.js + TypeScript
- Express
- PostgreSQL (`pg`)
- Zod (request validation)
- Jest + Supertest (tests)

---

## Setup Instructions

### Prerequisites

- Node.js (>= 18 recommended)
- PostgreSQL

### 1) Install dependencies

npm install

### 2) Configure environment variables

Create a `.env` file by copying the example:

cp .env.example .env

Update `.env` with your DB connection string:

DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/reservation_db
PORT=3000

### 3) Create database + run migration

Create the database (example):

createdb reservation_db

Run the SQL migration in `sql/001_create_reservations.sql`:

psql "$DATABASE_URL" -f sql/001_create_reservations.sql

> Note: The migration enables Postgres extensions `btree_gist` and `pgcrypto` to support the exclusion constraint and UUID generation.

---

## How to Run the Application

### Development mode (hot reload)

npm run dev

### Production-style run

npm run build
npm start

Server will start at:

http://localhost:3000

## API Endpoints

### Health check

GET/health

### Create reservation

POST/reservations

Body:

{
"resourceId": "room-1",
"userId": "u1",
"startTime": "2030-01-01T10:00:00Z",
"endTime": "2030-01-01T11:00:00Z"
}

Responses:

- `201` Created: returns reservation object
- `409` Conflict: overlapping reservation for same resource
- `400` Bad Request: validation errors / invalid time range

### List reservations

GET/reservations

Optional query params (nice-to-have):

- resourceId (filter)
- limit (default 50, max 100)
- offset (default 0)

Examples:

- /reservations
- /reservations?resourceId=room-1
- /reservations?resourceId=room-1&limit=10&offset=20

### Cancel reservation

DELETE/reservations/:id

Responses:

- `204` No Content: deleted
- `404` Not Found: id doesn’t exist
- `400` Bad Request: invalid UUID

---

## How to Run Tests

### 1) Create a test env file

Copy the example:

cp .env.example .env.test

Point it to a separate test database:

DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/reservation_test_db

### 2) Create test DB + run migration

createdb reservation_test_db
psql "$DATABASE_URL" -f sql/001_create_reservations.sql

> Make sure `$DATABASE_URL` points to the test DB when running the migration.

### 3) Run tests

npm test

Tests clean the `reservations` table before each test and close the DB pool after the suite finishes.

---

## Key Design Decisions

### Overlap prevention at the database layer

Overlapping reservations are prevented using a PostgreSQL **exclusion constraint**:

- It enforces non-overlap per `resourceId`
- It is safe under concurrency (prevents race conditions)
- Uses time ranges as **[start, end)**, meaning:

  - `endTime == next startTime` is allowed (adjacent bookings)

### Validation

- Zod validates incoming request bodies and returns consistent `400` errors for invalid input.
- The DB also enforces `start_time < end_time` as a backstop (`CHECK` constraint).

### Error handling

- Centralized Express error middleware converts key Postgres error codes into correct HTTP responses:

  - overlap constraint → `409 TIME_SLOT_UNAVAILABLE`
  - invalid time range → `400 INVALID_TIME_RANGE`

---

## Trade-offs and Assumptions

- `startTime` must be in the future (application-level validation).
  This is an assumption for a “reservation” system. If past reservations should be allowed (e.g., backfilling), this check can be removed.

- `resourceId` and `userId` are stored as `text`.
  This keeps the API flexible. If the system expects UUIDs for these fields, the schema could be tightened.

- The migration enables Postgres extensions (`btree_gist`, `pgcrypto`).
  In hosted or locked-down environments, extension creation might require admin permissions.

---

## What I Would Improve With More Time

- Add an update endpoint (e.g., reschedule) with the same non-overlap guarantees.
- Add more tests:

  - pagination edge cases
  - invalid query params
  - timezone/offset edge cases

- Add structured logging and request IDs.
- Add OpenAPI/Swagger documentation.
- Add Docker Compose for easier Postgres + test DB setup.
- Implement cursor-based pagination for large datasets (instead of limit/offset).

---
