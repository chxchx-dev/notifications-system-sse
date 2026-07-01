// Router that owns the notification API:
// - open SSE streams
// - send direct notifications
// - broadcast notifications
// - expose service status
const { Router } = require("express");
const { keepaliveIntervalMs } = require("../config");
const store = require("../notification-store");
const { setSseHeaders, writeSSE, createNotification } = require("../sse");

const router = Router();

// GET /api/notify?userId=123 — open SSE stream
router.get("/", (req, res) => {
  const { userId } = req.query;
  if (!userId) return res.status(400).json({ error: "userId required" });

  setSseHeaders(res);

  // Deliver offline notifications first so reconnecting clients catch up immediately.
  store.dequeue(userId).forEach((n) => writeSSE(res, n));
  store.addConnection(userId, res);
  console.log(`[SSE] ${userId} connected. Active: ${store.getActiveConnectionCount()}`);

  // SSE proxies often kill silent connections; this comment frame keeps the stream alive.
  const keepalive = setInterval(() => {
    if (!res.writableEnded) res.write(": keepalive\n\n");
  }, keepaliveIntervalMs);

  req.on("close", () => {
    clearInterval(keepalive);
    store.removeConnection(userId);
    console.log(`[SSE] ${userId} disconnected. Active: ${store.getActiveConnectionCount()}`);
  });
});

// POST /api/notify/send — send to a specific user (or queue if offline)
router.post("/send", (req, res) => {
  const { userId, type, data } = req.body;
  if (!userId || !type) return res.status(400).json({ error: "userId and type are required" });

  const notification = createNotification(type, data);
  const conn = store.getConnection(userId);

  // Send immediately when the user is online; otherwise store it for the next reconnect.
  if (conn && !conn.writableEnded) {
    writeSSE(conn, notification);
    console.log(`[NOTIFY] → ${userId}: ${type}`);
    return res.json({ sent: true, queued: false });
  }

  const queueSize = store.enqueue(userId, notification);
  console.log(`[QUEUE] ${userId}: ${type} (size: ${queueSize})`);
  res.json({ sent: false, queued: true, queueSize });
});

// POST /api/notify/broadcast — send to all connected users
router.post("/broadcast", (req, res) => {
  const { type, data } = req.body;
  if (!type) return res.status(400).json({ error: "type is required" });

  const notification = createNotification(type, data);
  let count = 0;

  // Iterate over active streams only; offline users do not receive broadcasts retroactively.
  for (const [, conn] of store.getAllConnections()) {
    if (!conn.writableEnded) {
      writeSSE(conn, notification);
      count++;
    }
  }

  console.log(`[BROADCAST] ${type} → ${count} users`);
  res.json({ sent: count });
});

// GET /api/notify/status — health check
router.get("/status", (_req, res) => {
  res.json({
    status: "ok",
    activeConnections: store.getActiveConnectionCount(),
    queuedUsers: store.getQueuedCount(),
    connectedUsers: store.getConnectedUsers(),
    uptime: process.uptime(),
  });
});

module.exports = router;
