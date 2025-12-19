import express from "express";
import reservationsRouter from "./routes/reservations";
import { errorHandler } from "./middleware/errorHandler";

export const app = express();

app.use(express.json());

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.use("/reservations", reservationsRouter);

app.use(errorHandler);
