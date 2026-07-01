// Shared helpers for formatting HTTP responses as Server-Sent Events.

/**
 * Prepares an Express response to stay open as an SSE stream.
 * @param {import("express").Response} res
 */
function setSseHeaders(res) {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
}

/**
 * Sends one SSE message with a JSON payload.
 * @param {import("express").Response} res
 * @param {object} data
 */
function writeSSE(res, data) {
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

/**
 * Creates the notification shape used by the API and browser client.
 * @param {string} type
 * @param {object} [data={}]
 */
function createNotification(type, data = {}) {
  return {
    id: Date.now(),
    type,
    data,
    timestamp: new Date().toISOString(),
  };
}

module.exports = { setSseHeaders, writeSSE, createNotification };
