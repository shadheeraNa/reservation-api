import request from "supertest";
import { app } from "../src/app";
import { query, closeDb } from "../src/db";

beforeEach(async () => {
  // Ensures isolation: every test starts from a clean DB state.
  // CASCADE future-proofs this if later add FK-related tables.
  await query("TRUNCATE TABLE reservations RESTART IDENTITY CASCADE;");
});

afterAll(async () => {
  // Ensures Jest exits cleanly: closes Postgres connections held by the pool.
  await closeDb();
});

describe("Reservation API", () => {
  test("GET /health returns ok", async () => {
    // Tests: basic liveness + routing is wired correctly.
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  test("POST /reservations creates a reservation (201) and returns required fields", async () => {
    // Tests: happy path creation + response shape (id/resourceId/userId/startTime/endTime/createdAt).
    const res = await request(app).post("/reservations").send({
      resourceId: "room-1",
      userId: "u1",
      startTime: "2030-01-01T10:00:00Z",
      endTime: "2030-01-01T11:00:00Z",
    });

    expect(res.status).toBe(201);

    // Tests: required fields exist and are formatted as expected.
    expect(res.body).toHaveProperty("id");
    expect(res.body).toMatchObject({ resourceId: "room-1", userId: "u1" });
    expect(typeof res.body.startTime).toBe("string");
    expect(typeof res.body.endTime).toBe("string");
    expect(typeof res.body.createdAt).toBe("string");
  });

  test("POST /reservations rejects overlap on same resource (409) with clear error", async () => {
    // Tests: core requirement — overlapping time windows for the SAME resource must fail.
    await request(app).post("/reservations").send({
      resourceId: "room-1",
      userId: "u1",
      startTime: "2030-01-01T10:00:00Z",
      endTime: "2030-01-01T11:00:00Z",
    });

    const res = await request(app).post("/reservations").send({
      resourceId: "room-1",
      userId: "u2",
      startTime: "2030-01-01T10:30:00Z",
      endTime: "2030-01-01T11:30:00Z",
    });

    expect(res.status).toBe(409);
    // Tests: error code/message is clear and consistent.
    expect(res.body.error).toBe("TIME_SLOT_UNAVAILABLE");
  });

  test("POST /reservations allows adjacent bookings (end == next start) (201)", async () => {
    // Tests: boundary condition — with [start,end) semantics, adjacency is NOT overlap.
    // (a booking ending at 11:00 and another starting at 11:00 is allowed.)
    await request(app).post("/reservations").send({
      resourceId: "room-1",
      userId: "u1",
      startTime: "2030-01-01T10:00:00Z",
      endTime: "2030-01-01T11:00:00Z",
    });

    const res = await request(app).post("/reservations").send({
      resourceId: "room-1",
      userId: "u2",
      startTime: "2030-01-01T11:00:00Z",
      endTime: "2030-01-01T12:00:00Z",
    });

    expect(res.status).toBe(201);
  });

  test("POST /reservations allows same time range on different resources (201)", async () => {
    // Tests: overlap rule is per resourceId — same time window on DIFFERENT resources should succeed.
    await request(app).post("/reservations").send({
      resourceId: "room-1",
      userId: "u1",
      startTime: "2030-01-01T10:00:00Z",
      endTime: "2030-01-01T11:00:00Z",
    });

    const res = await request(app).post("/reservations").send({
      resourceId: "room-2",
      userId: "u2",
      startTime: "2030-01-01T10:00:00Z",
      endTime: "2030-01-01T11:00:00Z",
    });

    expect(res.status).toBe(201);
  });

  test("POST /reservations rejects invalid time range when startTime > endTime (400)", async () => {
    // Tests: invalid ordering — startTime must be strictly before endTime.
    const res = await request(app).post("/reservations").send({
      resourceId: "room-1",
      userId: "u1",
      startTime: "2030-01-01T11:00:00Z",
      endTime: "2030-01-01T10:00:00Z",
    });

    expect(res.status).toBe(400);
  });

  test("POST /reservations rejects invalid time range when startTime == endTime (400)", async () => {
    // Tests: boundary condition — zero-length reservation is invalid (must be start < end).
    const res = await request(app).post("/reservations").send({
      resourceId: "room-1",
      userId: "u1",
      startTime: "2030-01-01T10:00:00Z",
      endTime: "2030-01-01T10:00:00Z",
    });

    expect(res.status).toBe(400);
  });

  test("GET /reservations returns a list (200)", async () => {
    // Tests: list endpoint returns array and includes created items.
    await request(app).post("/reservations").send({
      resourceId: "room-1",
      userId: "u1",
      startTime: "2030-01-01T10:00:00Z",
      endTime: "2030-01-01T11:00:00Z",
    });

    const res = await request(app).get("/reservations");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(1);
  });

  test("GET /reservations supports resourceId filter (200)", async () => {
    // Tests: filtering correctness — returns only reservations for the requested resourceId.
    await request(app).post("/reservations").send({
      resourceId: "room-1",
      userId: "u1",
      startTime: "2030-01-01T10:00:00Z",
      endTime: "2030-01-01T11:00:00Z",
    });

    await request(app).post("/reservations").send({
      resourceId: "room-2",
      userId: "u2",
      startTime: "2030-01-01T12:00:00Z",
      endTime: "2030-01-01T13:00:00Z",
    });

    const res = await request(app).get("/reservations?resourceId=room-1");
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].resourceId).toBe("room-1");
  });

  test("DELETE /reservations/:id returns 204 then 404 if repeated", async () => {
    // Tests: delete succeeds first time (resource removed),
    // and subsequent delete reports not-found.
    const created = await request(app).post("/reservations").send({
      resourceId: "room-1",
      userId: "u1",
      startTime: "2030-01-01T10:00:00Z",
      endTime: "2030-01-01T11:00:00Z",
    });

    const id = created.body.id;

    const del1 = await request(app).delete(`/reservations/${id}`);
    expect(del1.status).toBe(204);

    const del2 = await request(app).delete(`/reservations/${id}`);
    expect(del2.status).toBe(404);
  });

  test("DELETE /reservations/:id rejects bad uuid (400)", async () => {
    // Tests: input validation — malformed UUID returns a clean 400 (not a DB error/500).
    const res = await request(app).delete("/reservations/not-a-uuid");
    expect(res.status).toBe(400);
  });

  test("Concurrent overlapping POSTs: exactly one succeeds and only one row exists", async () => {
    // Tests: concurrency race condition scenario.
    // A naive implementation (SELECT then INSERT) can allow double-booking if two requests
    // check for overlaps at the same time before either INSERT happens.
    // Postgres exclusion constraint should guarantee:
    // - exactly one request succeeds (201)
    // - exactly one request fails with a conflict (409)
    // - the database ends up with exactly 1 reservation row for that resource/time.
    // This is "concurrency-ish" because we can't perfectly guarantee true simultaneity
    // in all environments, but it still validates the invariant: no double booking.

    const base = {
      resourceId: "room-1",
      startTime: "2030-01-01T10:00:00Z",
      endTime: "2030-01-01T11:00:00Z",
    };

    const req1 = request(app)
      .post("/reservations")
      .send({ ...base, userId: "u1" });
    const req2 = request(app)
      .post("/reservations")
      .send({ ...base, userId: "u2" });

    const [r1, r2] = await Promise.all([req1, req2]);

    const statuses = [r1.status, r2.status];
    const successCount = statuses.filter((s) => s === 201).length;
    const conflictCount = statuses.filter((s) => s === 409).length;

    expect(successCount).toBe(1);
    expect(conflictCount).toBe(1);

    // assert DB invariant directly.
    const countRes = await query<{ c: number }>(
      "SELECT COUNT(*)::int AS c FROM reservations WHERE resource_id = $1;",
      ["room-1"]
    );
    expect(countRes.rows[0].c).toBe(1);

    // Also assert the 409 response has the clear overlap error code.
    const conflictResp = r1.status === 409 ? r1 : r2;
    expect(conflictResp.body.error).toBe("TIME_SLOT_UNAVAILABLE");
  });
});
