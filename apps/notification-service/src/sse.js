function setSseHeaders(res) {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
}

function writeSSE(res, data) {
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function createNotification(type, data = {}) {
  return {
    id: Date.now(),
    type,
    data,
    timestamp: new Date().toISOString(),
  };
}

module.exports = { setSseHeaders, writeSSE, createNotification };
