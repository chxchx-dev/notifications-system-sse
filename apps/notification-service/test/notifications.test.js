const request = require("supertest");
const { app } = require("../src/server");
const { connections, queue } = require("../src/notification-store");

beforeEach(() => {
  connections.clear();
  queue.clear();
});

describe("POST /api/notify/send", () => {
  it("queues notification when user is not connected", async () => {
    const res = await request(app)
      .post("/api/notify/send")
      .send({ userId: "user-offline", type: "test-event", data: { foo: "bar" } });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ sent: false, queued: true, queueSize: 1 });
    expect(queue.get("user-offline")).toHaveLength(1);
  });

  it("returns 400 when userId is missing", async () => {
    const res = await request(app)
      .post("/api/notify/send")
      .send({ type: "test-event" });

    expect(res.status).toBe(400);
  });

  it("returns 400 when type is missing", async () => {
    const res = await request(app)
      .post("/api/notify/send")
      .send({ userId: "user-1" });

    expect(res.status).toBe(400);
  });
});

describe("POST /api/notify/broadcast", () => {
  it("returns 400 when type is missing", async () => {
    const res = await request(app)
      .post("/api/notify/broadcast")
      .send({});

    expect(res.status).toBe(400);
  });

  it("returns 0 sent when no active connections", async () => {
    const res = await request(app)
      .post("/api/notify/broadcast")
      .send({ type: "system-alert", data: {} });

    expect(res.status).toBe(200);
    expect(res.body.sent).toBe(0);
  });
});

describe("GET /api/notify/status", () => {
  it("returns service status", async () => {
    const res = await request(app).get("/api/notify/status");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(typeof res.body.uptime).toBe("number");
    expect(typeof res.body.activeConnections).toBe("number");
  });
});

describe("GET /api/notify (SSE endpoint)", () => {
  it("returns 400 without userId", async () => {
    const res = await request(app).get("/api/notify");
    expect(res.status).toBe(400);
  });
});
