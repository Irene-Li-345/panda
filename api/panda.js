const {handleRequest} = require('../server.cjs');

const {UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token} = process.env;
const prefix = `panda:${process.env.VERCEL_ENV || 'development'}:`;

async function redis(...command) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'},
    body: JSON.stringify(command),
  });
  const {result, error} = await response.json();
  if (!response.ok || error) throw new Error('Redis request failed');
  return result;
}

const store = {
  configured: Boolean(url && token),
  async allowAttempt() {
    const attempts = await redis('EVAL', `
      local count = redis.call('INCR', KEYS[1])
      if count == 1 then redis.call('EXPIRE', KEYS[1], 300) end
      return count
    `, 1, prefix + 'login-attempts');
    return attempts <= 8;
  },
  hasSession(session) {
    return this.configured && redis('EXISTS', prefix + 'session:' + session);
  },
  saveSession(session, seconds) {
    return redis('SET', prefix + 'session:' + session, '1', 'EX', seconds);
  },
  async readMenu() {
    if (!this.configured) return null;
    const value = await redis('GET', prefix + 'menu');
    return value === null ? null : JSON.parse(value);
  },
  saveMenu(revision, updated) {
    return redis('EVAL', `
      local current = redis.call('GET', KEYS[1])
      local revision = current and cjson.decode(current).revision or 0
      if revision ~= tonumber(ARGV[1]) then return 0 end
      redis.call('SET', KEYS[1], ARGV[2])
      return 1
    `, 1, prefix + 'menu', revision, JSON.stringify(updated));
  },
};

const routes = new Set(['/staff.html', '/staff-menu.html', '/staff-login', '/api/menu']);

module.exports = (req, res) => {
  const route = new URL(req.url, 'http://localhost').searchParams.get('pandaRoute');
  if (!routes.has(route)) return res.writeHead(404).end();
  req.url = route;
  return handleRequest(req, res, store);
};
