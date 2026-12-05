// Realtime push with Server-Sent Events (SSE). Each open browser keeps one light connection;
// when a room changes (reserve, check-in, release, class added...) the server pings everyone and screens refresh.
const clients = new Set();

function stream(req, res) {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write('retry: 3000\n\n');
  clients.add(res);
  req.on('close', () => clients.delete(res));
}

let timer = null;
function broadcast() {   // coalesce bursts (e.g. the sweep releasing several rooms at once) into one ping
  if (timer) return;
  timer = setTimeout(() => { timer = null; for (const c of clients) c.write(`event: rooms\ndata: ${Date.now()}\n\n`); }, 200);
}
setInterval(() => { for (const c of clients) c.write(': ping\n\n'); }, 25000).unref();   // keeps proxies and cloud load balancers from closing idle streams

module.exports = { stream, broadcast, count: () => clients.size };
