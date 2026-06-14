# SSE Notification Service

Real-time notification service built with Node.js, Express, and **Server-Sent Events (SSE)**. Designed to be dropped into any existing project as a standalone microservice or mounted as a router inside an existing Express app.

---

## Features

- Real-time push notifications via SSE (no WebSocket overhead)
- Directed notifications to a specific user
- Broadcast to all connected users
- Offline queue — messages sent while a user is disconnected are delivered on reconnect
- Keepalive pings to survive proxy/load-balancer timeouts
- Health check endpoint
- Drop-in `SSENotificationClient` browser class (extends `EventTarget`)
- Interactive test client at `/`

---

## Project structure

```
notifications-system-sse/
├── apps/
│   └── notification-service/
│       ├── src/
│       │   ├── config.js               # Environment variables in one place
│       │   ├── notification-store.js   # In-memory connections + queue (swappable)
│       │   ├── sse.js                  # SSE helpers: headers, write, createNotification
│       │   ├── routes/
│       │   │   └── notify.js           # Express Router — all /api/notify endpoints
│       │   └── server.js               # App bootstrap (thin entry point)
│       ├── public/
│       │   ├── sse-client.js           # Reusable browser client class
│       │   └── index.html              # Test UI
│       ├── test/
│       │   └── notifications.test.js
│       ├── Dockerfile
│       └── package.json
├── docker-compose.yml
└── .env
```

---

## Quick start (standalone)

### 1. Clone and install

```bash
git clone <repo-url>
cd notifications-system-sse
pnpm install          # or: npm install inside apps/notification-service
```

### 2. Configure environment

```bash
cp .env.example .env   # or create .env manually
```

```env
NODE_ENV=development
PORT=3001
CORS_ORIGIN=*
```

### 3. Run

```bash
# Development (auto-reload)
pnpm dev

# Production
pnpm start
```

Open `http://localhost:3001` to access the test client.

---

## Integration into an existing Express project

The notification logic is isolated in `src/routes/notify.js` and `src/notification-store.js`. You can copy those two files (plus `src/sse.js` and `src/config.js`) into your project and mount the router.

### Step 1 — Copy the files

```
your-project/
└── src/
    └── notifications/
        ├── config.js
        ├── notification-store.js
        ├── sse.js
        └── routes/
            └── notify.js
```

### Step 2 — Mount the router

```js
// your app.js / server.js
const express = require("express");
const notifyRouter = require("./notifications/routes/notify");

const app = express();
app.use(express.json());

// Mount under any path you want
app.use("/api/notify", notifyRouter);
```

That's it. The router exposes all four endpoints under whatever prefix you choose.

### Step 3 — Send notifications from your own code

Import the store directly to trigger notifications from anywhere in your backend (e.g., after a database write, a payment event, a CRM update):

```js
const store = require("./notifications/notification-store");
const { writeSSE, createNotification } = require("./notifications/sse");

// Inside any controller / service / event handler:
function notifyUser(userId, type, data) {
  const notification = createNotification(type, data);
  const conn = store.getConnection(userId);

  if (conn && !conn.writableEnded) {
    writeSSE(conn, notification);
  } else {
    store.enqueue(userId, notification); // delivered on next reconnect
  }
}

// Example — after a CRM update:
notifyUser("user-42", "contact-status-changed", {
  contactId: "contact-123",
  newStatus: "prospect",
});
```

---

## Frontend — SSENotificationClient

`public/sse-client.js` is a self-contained browser class that you can copy to any frontend project (vanilla JS, React, Vue, etc.). It extends the native `EventTarget` API.

### Vanilla JS

```html
<script src="/sse-client.js"></script>
<script>
  const client = new SSENotificationClient({ baseUrl: "http://localhost:3001" });

  client.addEventListener("connected", (e) => {
    console.log("Connected as", e.detail.userId);
  });

  // Listen to every notification
  client.addEventListener("notification", (e) => {
    console.log("New notification:", e.detail);
  });

  // Or listen to a specific notification type
  client.addEventListener("contact-status-changed", (e) => {
    const { contactId, newStatus } = e.detail.data;
    updateContactCard(contactId, newStatus);
  });

  client.addEventListener("error", () => {
    console.warn("Connection lost — browser will retry automatically");
  });

  client.connect("user-42");
</script>
```

### React hook

```jsx
import { useEffect, useRef } from "react";

export function useSSE(userId) {
  const clientRef = useRef(null);

  useEffect(() => {
    if (!userId) return;

    const client = new SSENotificationClient({ baseUrl: "" }); // same origin
    clientRef.current = client;
    client.connect(userId);

    return () => client.disconnect();
  }, [userId]);

  return clientRef.current;
}

// Usage in a component:
function ContactsPage({ userId }) {
  const client = useSSE(userId);

  useEffect(() => {
    if (!client) return;

    const handler = (e) => setContacts((prev) => updateContact(prev, e.detail.data));
    client.addEventListener("contact-status-changed", handler);
    return () => client.removeEventListener("contact-status-changed", handler);
  }, [client]);
}
```

### SSENotificationClient API

| Method / Property | Description |
|---|---|
| `new SSENotificationClient({ baseUrl })` | Create client. `baseUrl` defaults to `""` (same origin). |
| `client.connect(userId)` | Open SSE stream for this user. Closes any previous connection first. |
| `client.disconnect()` | Close the stream manually. |
| `client.connected` | `true` when the SSE stream is open. |
| `client.userId` | Currently connected user ID, or `null`. |
| `client.send(targetUserId, type, data)` | POST a notification to a specific user. Returns `Promise<{ sent, queued, queueSize? }>`. |
| `client.broadcast(type, data)` | POST a broadcast to all connected users. Returns `Promise<{ sent }>`. |

**Events dispatched (addEventListener):**

| Event | `e.detail` | When |
|---|---|---|
| `connected` | `{ userId }` | SSE stream opened |
| `disconnected` | `{ userId }` | `client.disconnect()` was called |
| `error` | `{ userId }` | Connection dropped (browser retries automatically) |
| `notification` | `Notification` | Every incoming message |
| `<notification.type>` | `Notification` | Per-type listener (e.g. `contact-status-changed`) |
| `raw` | `string` | Unparseable SSE message |

**Notification shape:**

```ts
{
  id: number;        // Date.now() at send time
  type: string;      // e.g. "contact-status-changed"
  data: object;      // arbitrary payload
  timestamp: string; // ISO 8601
}
```

---

## API reference

All endpoints are prefixed with `/api/notify` (or whatever path you mount the router at).

### `GET /api/notify?userId=<id>`

Opens an SSE stream for the given user. Immediately drains any queued notifications, then stays open.

**Response headers:**
```
Content-Type: text/event-stream
Cache-Control: no-cache
Connection: keep-alive
```

**Error:**
```json
{ "error": "userId required" }   // 400
```

---

### `POST /api/notify/send`

Send a notification to a specific user. If the user is not connected, the notification is queued and delivered on next reconnect.

**Body:**
```json
{
  "userId": "user-42",
  "type": "contact-status-changed",
  "data": { "contactId": "c-1", "newStatus": "prospect" }
}
```

**Response — user online:**
```json
{ "sent": true, "queued": false }
```

**Response — user offline:**
```json
{ "sent": false, "queued": true, "queueSize": 1 }
```

**Error:**
```json
{ "error": "userId and type are required" }   // 400
```

---

### `POST /api/notify/broadcast`

Send a notification to every currently connected user.

**Body:**
```json
{
  "type": "system-alert",
  "data": { "message": "Scheduled maintenance in 10 min" }
}
```

**Response:**
```json
{ "sent": 3 }   // number of users who received it
```

---

### `GET /api/notify/status`

Health check. Returns service state and connected user list.

**Response:**
```json
{
  "status": "ok",
  "activeConnections": 2,
  "queuedUsers": 1,
  "connectedUsers": ["user-1", "user-42"],
  "uptime": 183.42
}
```

---

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3001` | Port the service listens on |
| `CORS_ORIGIN` | `*` | Allowed CORS origin. Use your frontend URL in production (e.g. `https://app.example.com`) |
| `NODE_ENV` | `development` | `development` or `production` |
| `KEEPALIVE_INTERVAL_MS` | `30000` | How often keepalive comments are sent to prevent proxy timeouts |

---

## Docker

### Build and run with Docker

```bash
docker build -t notification-service ./apps/notification-service
docker run -p 3001:3001 --env-file .env notification-service
```

### Docker Compose (recommended)

```bash
# Start
docker compose up -d

# Stop
docker compose down

# View logs
docker compose logs -f notification-service
```

The compose file includes a health check that polls `/api/notify/status` every 30 seconds.

---

## Testing

```bash
pnpm test
# or inside apps/notification-service:
npm test
```

Tests use [Jest](https://jestjs.io/) + [Supertest](https://github.com/ladjs/supertest) and cover:

- Notification queuing for offline users
- Input validation (missing `userId`, missing `type`)
- Broadcast with no active connections
- Health status endpoint
- SSE endpoint validation

---

## Extending

### Swap the in-memory store for Redis

`src/notification-store.js` exports named functions (`addConnection`, `enqueue`, `dequeue`, etc.). Replace the Map-based implementation with Redis calls behind the same interface and the routes need zero changes.

```js
// notification-store.js — Redis version sketch
const redis = require("redis");
const client = redis.createClient({ url: process.env.REDIS_URL });

async function enqueue(userId, notification) {
  await client.lPush(`queue:${userId}`, JSON.stringify(notification));
  return client.lLen(`queue:${userId}`);
}

async function dequeue(userId) {
  const items = await client.lRange(`queue:${userId}`, 0, -1);
  await client.del(`queue:${userId}`);
  return items.map(JSON.parse);
}

// ... rest of the interface
```

### Add authentication

Validate the `userId` in the SSE endpoint before opening the stream:

```js
// In routes/notify.js, inside the GET "/" handler:
router.get("/", async (req, res) => {
  const { userId, token } = req.query;
  if (!userId) return res.status(400).json({ error: "userId required" });

  const valid = await verifyToken(token, userId);
  if (!valid) return res.status(401).json({ error: "Unauthorized" });

  // ... rest of the handler
});
```

### Add per-type notification handlers on the server

You can subscribe to specific types server-side by wrapping `writeSSE`:

```js
const { EventEmitter } = require("events");
const notificationBus = new EventEmitter();

// In any service:
notificationBus.on("contact-status-changed", ({ userId, data }) => {
  // trigger side effects, logging, webhooks, etc.
});
```

---

## Architecture

```
Browser                     Node.js Service
──────────────────────────────────────────────────────────
EventSource ──GET /api/notify?userId=X──► SSE stream (long-lived)
                                          ├─ drains queue on connect
                                          └─ keepalive every 30s

fetch POST /api/notify/send ────────────► if online  → writeSSE
                                          if offline → queue.push

fetch POST /api/notify/broadcast ───────► forEach connection → writeSSE

fetch GET /api/notify/status ───────────► { status, activeConnections, ... }
```

---

## License

MIT
