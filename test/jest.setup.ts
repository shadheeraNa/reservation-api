import dotenv from "dotenv";

// Load test env and override anything from .env
dotenv.config({ path: ".env.test", override: true, quiet: true });

// Ensure test mode
process.env.NODE_ENV = "test";
