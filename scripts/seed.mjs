import { config } from "dotenv";
config();

// Dynamic import after env loaded — use compiled path via tsx if available
// Fallback: hit the API after server starts. This script uses pg directly for bootstrap.

import pg from "pg";

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

async function main() {
  const client = await pool.connect();
  try {
    const res = await client.query("select count(*)::int as c from recipes");
    console.log("recipes in db:", res.rows[0].c);
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
