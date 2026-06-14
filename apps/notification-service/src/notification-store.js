// In-memory store. Swap these Maps for a Redis/DB adapter to support
// multi-instance deployments or durable queues.

const connections = new Map(); // userId -> Response
const queue = new Map();       // userId -> Notification[]

function addConnection(userId, res) {
  connections.set(userId, res);
}

function removeConnection(userId) {
  connections.delete(userId);
}

function getConnection(userId) {
  return connections.get(userId);
}

function getAllConnections() {
  return connections;
}

function getActiveConnectionCount() {
  return connections.size;
}

function getConnectedUsers() {
  return Array.from(connections.keys());
}

function enqueue(userId, notification) {
  const pending = queue.get(userId) || [];
  pending.push(notification);
  queue.set(userId, pending);
  return pending.length;
}

function dequeue(userId) {
  const pending = queue.get(userId) || [];
  queue.delete(userId);
  return pending;
}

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
