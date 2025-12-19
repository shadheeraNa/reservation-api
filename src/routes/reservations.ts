import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler";
import { query } from "../db";

const router = Router();

// Use z.coerce.date() to accept ISO strings and convert to Date safely
const createReservationSchema = z.object({
  resourceId: z.string().min(1),
  userId: z.string().min(1),
  startTime: z.coerce.date(),
  endTime: z.coerce.date(),
});

const uuidSchema = z.string().uuid();

/**
 * Shape of a row returned from Postgres for our reservations table.
 * pg returns timestamptz columns as JS Date objects by default.
 */
type ReservationRow = {
  id: string;
  resource_id: string;
  user_id: string;
  start_time: Date;
  end_time: Date;
  created_at: Date;
};

function toReservation(row: ReservationRow) {
  return {
    id: row.id,
    resourceId: row.resource_id,
    userId: row.user_id,
    startTime: row.start_time.toISOString(),
    endTime: row.end_time.toISOString(),
    createdAt: row.created_at.toISOString(),
  };
}

// POST /reservations
router.post(
  "/",
  asyncHandler(async (req, res) => {
    const body = createReservationSchema.parse(req.body);

    // extra validation before DB (DB also enforces start_time < end_time)
    if (body.startTime >= body.endTime) {
      return res.status(400).json({
        error: "INVALID_TIME_RANGE",
        message: "startTime must be before endTime.",
      });
    }

    const now = new Date();
    if (body.startTime < now) {
      return res.status(400).json({
        error: "START_TIME_IN_PAST",
        message: "startTime must be in the future.",
      });
    }

    const result = await query<ReservationRow>(
      `
      INSERT INTO reservations (resource_id, user_id, start_time, end_time)
      VALUES ($1, $2, $3, $4)
      RETURNING id, resource_id, user_id, start_time, end_time, created_at;
      `,
      [body.resourceId, body.userId, body.startTime, body.endTime]
    );

    res.status(201).json(toReservation(result.rows[0]));
  })
);

// GET /reservations?resourceId=...&limit=...&offset=...
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const resourceId =
      typeof req.query.resourceId === "string"
        ? req.query.resourceId
        : undefined;

    // Safer parsing: avoids NaN breaking SQL LIMIT/OFFSET
    const limitRaw = Number.parseInt(String(req.query.limit ?? "50"), 10);
    const offsetRaw = Number.parseInt(String(req.query.offset ?? "0"), 10);

    const limit =
      Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 100) : 50;

    const offset = Number.isFinite(offsetRaw) && offsetRaw >= 0 ? offsetRaw : 0;

    const params: (string | number)[] = [];
    let where = "";

    if (resourceId) {
      params.push(resourceId);
      where = `WHERE resource_id = $${params.length}`;
    }

    params.push(limit, offset);

    const result = await query<ReservationRow>(
      `
      SELECT id, resource_id, user_id, start_time, end_time, created_at
      FROM reservations
      ${where}
      ORDER BY start_time ASC
      LIMIT $${params.length - 1} OFFSET $${params.length};
      `,
      params
    );

    res.json(result.rows.map(toReservation));
  })
);

// DELETE /reservations/:id
router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = req.params.id;

    // Validate UUID to return a clean 400 instead of a DB error
    if (!uuidSchema.safeParse(id).success) {
      return res
        .status(400)
        .json({ error: "INVALID_ID", message: "id must be a UUID." });
    }

    const result = await query<{ id: string }>(
      `DELETE FROM reservations WHERE id = $1 RETURNING id;`,
      [id]
    );

    if (result.rowCount === 0) {
      return res
        .status(404)
        .json({ error: "NOT_FOUND", message: "Reservation not found." });
    }

    return res.status(204).send();
  })
);

export default router;
