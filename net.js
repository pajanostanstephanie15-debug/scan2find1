// Helpers so room QR codes and the login page point at an address a phone can actually open.
const os = require('os');
const LOCAL = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0']);

// LAN addresses of this computer, best guess first (home/campus Wi-Fi ranges before virtual adapters).
function lanIPs() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces()))
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) out.push(i.address);
  const rank = ip => (/^192\.168\./.test(ip) ? 0 : /^10\./.test(ip) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3);
  return out.sort((a, b) => rank(a) - rank(b));
}

// The base URL to put inside a QR code. Order: PUBLIC_URL env (a deployed or tunnel link) > what the browser used,
// unless that is localhost, in which case swap in this computer's LAN IP.
function publicBase(req, wanted) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, '');
  let base = String(wanted || `${req.protocol}://${req.get('host')}`);
  try {
    const u = new URL(base);
    if (LOCAL.has(u.hostname)) { const ip = lanIPs()[0]; if (ip) { u.hostname = ip; base = u.origin; } }
  } catch { /* keep as is */ }
  return base.replace(/\/$/, '');
}
module.exports = { lanIPs, publicBase };
