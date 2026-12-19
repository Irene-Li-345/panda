const {createHmac, timingSafeEqual} = require('node:crypto');
const {existsSync, readFileSync} = require('node:fs');
const {join} = require('node:path');
const {handleRequest} = require('../server.cjs');

const {UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN, KV_REST_API_URL, KV_REST_API_TOKEN} = process.env;
const [url, token] = UPSTASH_REDIS_REST_URL && UPSTASH_REDIS_REST_TOKEN
  ? [UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN]
  : [KV_REST_API_URL, KV_REST_API_TOKEN];
const prefix = `panda:${process.env.VERCEL_ENV || 'development'}:`;
const passphrase = process.env.PANDA_STAFF_PASSPHRASE;
const pin = process.env.PANDA_STAFF_PIN;
const keyPath = join(__dirname, '..', 'staff', 'session-key.txt');
const signingSecret = process.env.PANDA_STAFF_SESSION_SECRET
  || (existsSync(keyPath) ? readFileSync(keyPath, 'utf8') : '');
const prototypePin = !(url && token) && /^\d{6}$/.test(pin ?? '')
  && /^[a-f0-9]{64}$/i.test(signingSecret ?? '');
const credential = prototypePin ? pin : passphrase;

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
  async readAnnouncement() {
    if (!this.configured) return null;
    const value = await redis('GET', prefix + 'announcement');
    return value === null ? null : JSON.parse(value);
  },
  saveAnnouncement(announcement) {
    return redis('SET', prefix + 'announcement', JSON.stringify(announcement));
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

function signature(purpose, value) {
  return createHmac('sha256', prototypePin ? signingSecret : passphrase)
    .update(prefix + purpose + ':' + value).digest('hex');
}

const statelessStore = {
  configured: prototypePin || Boolean(passphrase && passphrase.length >= 24 && passphrase.length <= 128),
  authenticate(value) {
    return timingSafeEqual(Buffer.from(signature('login', value)), Buffer.from(signature('login', credential)));
  },
  createSession(expires) {
    const expiry = expires.toString(16).padStart(12, '0');
    return expiry + signature('session', expiry + ':' + credential).slice(0, 52);
  },
  hasSession(session) {
    if (!this.configured) return false;
    const expires = Number.parseInt(session.slice(0, 12), 16);
    return expires > Date.now()
      && timingSafeEqual(Buffer.from(session), Buffer.from(this.createSession(expires)));
  },
  readAnnouncement: store.readAnnouncement.bind(store),
  saveAnnouncement: store.configured ? store.saveAnnouncement : null,
  readMenu: store.readMenu.bind(store),
  saveMenu: store.configured ? store.saveMenu : null,
};

const routes = new Set(['/staff.html', '/staff-menu.html', '/staff-login', '/api/menu', '/api/announcement']);

module.exports = (req, res) => {
  const route = new URL(req.url, 'http://localhost').searchParams.get('pandaRoute');
  if (!routes.has(route)) return res.writeHead(404).end();
  req.url = route;
  return handleRequest(req, res, prototypePin || passphrase ? statelessStore : store);
};
