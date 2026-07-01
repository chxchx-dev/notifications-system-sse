// Centralized environment parsing so the rest of the app consumes typed values.
require("dotenv").config();

module.exports = {
  port: parseInt(process.env.PORT) || 3001,
  corsOrigin: process.env.CORS_ORIGIN || "*",
  nodeEnv: process.env.NODE_ENV || "development",
  keepaliveIntervalMs: parseInt(process.env.KEEPALIVE_INTERVAL_MS) || 30_000,
};
