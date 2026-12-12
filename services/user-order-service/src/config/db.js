const { Pool } = require("pg");
const dotenv = require("dotenv");

dotenv.config();

const isLocalHost = (url) =>
  !url || url.includes("localhost") || url.includes("127.0.0.1");

const useSsl =
  process.env.DB_SSL !== undefined
    ? process.env.DB_SSL === "true"
    : Boolean(process.env.DATABASE_URL) && !isLocalHost(process.env.DATABASE_URL);

const poolConfig = process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
      ssl: useSsl ? { rejectUnauthorized: false } : false,
    }
  : {
      user: process.env.DB_USER,
      host: process.env.DB_HOST,
      database: process.env.DB_NAME,
      password: process.env.DB_PASSWORD,
      port: process.env.DB_PORT,
      ssl: useSsl ? { rejectUnauthorized: false } : false,
    };

const pool = new Pool(poolConfig);

pool.on("error", (error) => {
  console.error("Unexpected PostgreSQL pool error:", error.message);
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const connectDB = async () => {
  const maxAttempts = 10;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await pool.query("SELECT NOW()");

      console.log("PostgreSQL connected");

      await createTables();

      return;
    } catch (error) {
      console.error(
        `PostgreSQL connection failed (attempt ${attempt}/${maxAttempts}):`,
        error.message,
      );

      if (attempt === maxAttempts) {
        console.error("Giving up on PostgreSQL connection.");
        process.exit(1);
      }

      await sleep(3000);
    }
  }
};

const createTables = async () => {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      email VARCHAR(150) UNIQUE NOT NULL,
      password VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY,

      user_id INTEGER NOT NULL
        REFERENCES users(id),

      restaurant_id VARCHAR(100) NOT NULL,

      items JSONB NOT NULL,

      total_amount NUMERIC(10, 2) NOT NULL,

      delivery_address TEXT NOT NULL,

      status VARCHAR(30)
        DEFAULT 'PLACED',

      created_at TIMESTAMP
        DEFAULT CURRENT_TIMESTAMP
    );
  `);

  console.log("PostgreSQL tables ready");
};

module.exports = { connectDB, pool };
