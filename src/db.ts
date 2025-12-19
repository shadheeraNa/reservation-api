import { Pool, QueryResultRow } from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error(
    "DATABASE_URL is missing. Check your .env file location/name."
  );
}

export const pool = new Pool({ connectionString });

export const query = <T extends QueryResultRow = any>(
  text: string,
  params?: any[]
) => {
  return pool.query<T>(text, params);
};

export const closeDb = () => pool.end();
