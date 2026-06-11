require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3001;
const CORS_ORIGIN = process.env.CORS_ORIGIN || "*";

// In-memory stores
const connections = new Map(); // userId -> Response
const queue = new Map();       // userId -> Notification[]

app.use(cors({ origin: CORS_ORIGIN }));
app.use(express.json());
app.use(express.static(path.join(__dirname, "../public")));

// GET /api/notify?userId=123
app.get("/api/notify", (req, res) => {
  const { userId } = req.query;

  if (!userId) {
    return res.status(400).json({ error: "userId required" });
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  // Send queued notifications
  const pending = queue.get(userId) || [];
  pending.forEach((notif) => writeSSE(res, notif));
  queue.delete(userId);

  connections.set(userId, res);
  console.log(`[SSE] User ${userId} connected. Active: ${connections.size}`);

  // Keepalive every 30s to prevent proxy timeouts
  const keepalive = setInterval(() => {
    if (!res.writableEnded) res.write(": keepalive\n\n");
  }, 30000);

  req.on("close", () => {
    clearInterval(keepalive);
    connections.delete(userId);
    console.log(`[SSE] User ${userId} disconnected. Active: ${connections.size}`);
  });
});

// POST /api/notify/send  — trigger a notification (testing + CRM integration)
app.post("/api/notify/send", (req, res) => {
  const { userId, type, data } = req.body;

  if (!userId || !type) {
    return res.status(400).json({ error: "userId and type are required" });
  }

  const payload = {
    id: Date.now(),
    type,
    data: data || {},
    timestamp: new Date().toISOString(),
  };

  const conn = connections.get(userId);
  if (conn && !conn.writableEnded) {
    writeSSE(conn, payload);
    console.log(`[NOTIFY] Sent to ${userId}: ${type}`);
    return res.json({ sent: true, queued: false });
  }

  // User not connected — queue for when they reconnect
  const pending = queue.get(userId) || [];
  pending.push(payload);
  queue.set(userId, pending);
  console.log(`[QUEUE] Queued for ${userId}: ${type} (queue size: ${pending.length})`);
  res.json({ sent: false, queued: true, queueSize: pending.length });
});

// POST /api/notify/broadcast  — send to all connected users
app.post("/api/notify/broadcast", (req, res) => {
  const { type, data } = req.body;

  if (!type) {
    return res.status(400).json({ error: "type is required" });
  }

  const payload = {
    id: Date.now(),
    type,
    data: data || {},
    timestamp: new Date().toISOString(),
  };

  let count = 0;
  for (const [userId, conn] of connections.entries()) {
    if (!conn.writableEnded) {
      writeSSE(conn, payload);
      count++;
    }
  }

  console.log(`[BROADCAST] ${type} sent to ${count} users`);
  res.json({ sent: count });
});

// GET /api/notify/status  — health + active connections
app.get("/api/notify/status", (_req, res) => {
  res.json({
    status: "ok",
    activeConnections: connections.size,
    queuedUsers: queue.size,
    connectedUsers: Array.from(connections.keys()),
    uptime: process.uptime(),
  });
});

function writeSSE(response, data) {
  response.write(`data: ${JSON.stringify(data)}\n\n`);
}

const server = app.listen(PORT, () => {
  console.log(`Notification service running on http://localhost:${PORT}`);
});

// Graceful shutdown
process.on("SIGTERM", () => {
  server.close(() => {
    console.log("Server closed");
    process.exit(0);
  });
});

module.exports = { app, connections, queue };
