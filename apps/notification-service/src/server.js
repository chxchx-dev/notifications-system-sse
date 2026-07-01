// Entry point for the notification service.
// It wires shared middleware, serves the demo client, and mounts the SSE API.
const express = require("express");
const cors = require("cors");
const path = require("path");
const { port, corsOrigin } = require("./config");
const notifyRouter = require("./routes/notify");

const app = express();

app.use(cors({ origin: corsOrigin }));
app.use(express.json());
app.use(express.static(path.join(__dirname, "../public")));
app.use("/api/notify", notifyRouter);

if (require.main === module) {
  // Start the HTTP server only when this file is executed directly.
  const server = app.listen(port, () => {
    console.log(`Notification service running on http://localhost:${port}`);
  });

  process.on("SIGTERM", () => {
    // Close open connections cleanly so containers can stop without dropping work abruptly.
    server.close(() => {
      console.log("Server closed");
      process.exit(0);
    });
  });
}

module.exports = { app };
