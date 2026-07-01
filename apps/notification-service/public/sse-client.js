/**
 * SSENotificationClient
 *
 * Drop-in SSE client that works in any browser or framework.
 * Extends EventTarget so you can use addEventListener / removeEventListener.
 *
 * Quick start:
 *   const client = new SSENotificationClient({ baseUrl: 'http://localhost:3001' });
 *   client.addEventListener('connected', () => console.log('online'));
 *   client.addEventListener('contact-status-changed', (e) => console.log(e.detail));
 *   client.connect('user-123');
 *
 * Events dispatched:
 *   connected        — SSE stream opened         { detail: { userId } }
 *   disconnected     — client.disconnect() called { detail: { userId } }
 *   error            — connection lost            { detail: { userId } }
 *   notification     — every incoming message     { detail: Notification }
 *   <notification.type> — per-type event          { detail: Notification }
 *   raw              — unparseable message        { detail: string }
 */
class SSENotificationClient extends EventTarget {
  #baseUrl;
  #userId = null;
  #eventSource = null;

  // Stores the base service URL once so every request uses the same origin/prefix.
  constructor({ baseUrl = "" } = {}) {
    super();
    this.#baseUrl = baseUrl.replace(/\/$/, "");
  }

  // Exposes whether the underlying EventSource is fully open.
  get connected() {
    return this.#eventSource?.readyState === EventSource.OPEN;
  }

  // Returns the user currently bound to the SSE stream.
  get userId() {
    return this.#userId;
  }

  // Opens a new SSE stream for the provided user and emits browser-friendly events.
  connect(userId) {
    if (!userId) throw new Error("userId is required");
    if (this.#eventSource) this.disconnect();

    this.#userId = userId;
    this.#eventSource = new EventSource(
      `${this.#baseUrl}/api/notify?userId=${encodeURIComponent(userId)}`
    );

    this.#eventSource.onopen = () => {
      this.dispatchEvent(new CustomEvent("connected", { detail: { userId } }));
    };

    this.#eventSource.onmessage = (e) => {
      try {
        const notification = JSON.parse(e.data);
        // Emit a generic event plus a type-specific one for ergonomic subscriptions.
        this.dispatchEvent(new CustomEvent("notification", { detail: notification }));
        this.dispatchEvent(new CustomEvent(notification.type, { detail: notification }));
      } catch {
        this.dispatchEvent(new CustomEvent("raw", { detail: e.data }));
      }
    };

    this.#eventSource.onerror = () => {
      this.dispatchEvent(new CustomEvent("error", { detail: { userId } }));
    };
  }

  // Closes the current stream and informs listeners that the client went offline.
  disconnect() {
    this.#eventSource?.close();
    this.#eventSource = null;
    const userId = this.#userId;
    this.#userId = null;
    this.dispatchEvent(new CustomEvent("disconnected", { detail: { userId } }));
  }

  // Sends a direct notification through the REST endpoint.
  async send(targetUserId, type, data = {}) {
    const res = await fetch(`${this.#baseUrl}/api/notify/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: targetUserId, type, data }),
    });
    return res.json();
  }

  // Sends the same notification payload to every active connection.
  async broadcast(type, data = {}) {
    const res = await fetch(`${this.#baseUrl}/api/notify/broadcast`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, data }),
    });
    return res.json();
  }
}
