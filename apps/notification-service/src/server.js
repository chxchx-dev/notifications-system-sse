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
  const server = app.listen(port, () => {
    console.log(`Notification service running on http://localhost:${port}`);
  });

  process.on("SIGTERM", () => {
    server.close(() => {
      console.log("Server closed");
      process.exit(0);
    });
  });
}

module.exports = { app };
