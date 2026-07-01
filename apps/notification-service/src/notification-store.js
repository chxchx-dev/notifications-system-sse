// In-memory store. Swap these Maps for a Redis/DB adapter to support
// multi-instance deployments or durable queues.

const connections = new Map(); // userId -> Response
const queue = new Map();       // userId -> Notification[]

// Registers the active SSE response for a user that just connected.
function addConnection(userId, res) {
  connections.set(userId, res);
}

// Removes the active SSE response when the browser disconnects.
function removeConnection(userId) {
  connections.delete(userId);
}

// Returns the open SSE response for a user, if one exists.
function getConnection(userId) {
  return connections.get(userId);
}

// Exposes every active connection so broadcast can iterate over them.
function getAllConnections() {
  return connections;
}

// Reports how many users currently hold an open SSE stream.
function getActiveConnectionCount() {
  return connections.size;
}

// Lists user IDs with an active connection, useful for health/status endpoints.
function getConnectedUsers() {
  return Array.from(connections.keys());
}

// Saves a notification until the user reconnects.
function enqueue(userId, notification) {
  const pending = queue.get(userId) || [];
  pending.push(notification);
  queue.set(userId, pending);
  return pending.length;
}

// Returns and clears the pending notifications for a user.
function dequeue(userId) {
  const pending = queue.get(userId) || [];
  queue.delete(userId);
  return pending;
}

// Counts users that currently have at least one queued message.
function getQueuedCount() {
  return queue.size;
}

module.exports = {
  connections,
  queue,
  addConnection,
  removeConnection,
  getConnection,
  getAllConnections,
  getActiveConnectionCount,
  getConnectedUsers,
  enqueue,
  dequeue,
  getQueuedCount,
};
