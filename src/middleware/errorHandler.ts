import { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";

export function errorHandler(
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  // Zod validation errors
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: "VALIDATION_ERROR",
      details: err.issues,
    });
  }

  // 22P02 = invalid_text_representation (e.g., invalid uuid)
  if (err?.code === "22P02") {
    return res.status(400).json({
      error: "INVALID_INPUT",
      message: "Invalid input format.",
    });
  }

  // 23P01 = exclusion_violation ("no overlap" constraint)
  if (err?.code === "23P01") {
    return res.status(409).json({
      error: "TIME_SLOT_UNAVAILABLE",
      message: "Resource already reserved for that time range.",
    });
  }

  // 23514 = check_violation (start_time < end_time check)
  if (err?.code === "23514") {
    return res.status(400).json({
      error: "INVALID_TIME_RANGE",
      message: "startTime must be before endTime.",
    });
  }

  console.error(err);
  return res.status(500).json({ error: "INTERNAL_SERVER_ERROR" });
}
