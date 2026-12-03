const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const lunchMenu = require('./lunch-menu.json');
const regularMenu = require('./regular-menu.json');
const secondMenuPage = require('./second-menu-page.json');
const importedChineseNames = new Map([...regularMenu, ...secondMenuPage].map(dish => [dish[0], dish[5]]));

const menuPath = path.join(__dirname, '.panda-menu.json');
const pinPath = path.join(__dirname, '.panda-staff-pin');
const staffSessions = new Map();
const sessionDuration = 8 * 60 * 60 * 1000;
const attemptWindow = 5 * 60 * 1000;
let failedAttempts = 0;
let attemptReset = 0;

function signedIn(req) {
  const token = req.headers.cookie?.match(/(?:^|;\s*)panda_staff=([a-f0-9]{64})(?:;|$)/)?.[1];
  return (staffSessions.get(token) ?? 0) > Date.now();
}

async function staffLogin(req, res) {
  const go = (location, headers = {}) => res.writeHead(303, {
    Location: location, 'Cache-Control': 'no-store', ...headers,
  }).end();
  const now = Date.now();
  if (now >= attemptReset) {
    failedAttempts = 0;
    attemptReset = now + attemptWindow;
  }
  if (failedAttempts >= 8) return go('/staff-login.html?status=locked');
  const configured = process.env.PANDA_STAFF_PIN ??
    (fs.existsSync(pinPath) ? fs.readFileSync(pinPath, 'utf8').trim() : '');
  if (!/^\d{6}$/.test(configured)) return go('/staff-login.html?status=unavailable');
  let body = '';
  for await (const chunk of req) {
    if (body.length + chunk.length > 256) return go('/staff-login.html?status=invalid');
    body += chunk;
  }
  const form = new URLSearchParams(body);
  const pin = form.get('pin') ?? '';
  const retry = form.get('next') === 'menu' ? '&next=menu' : '';
  if (failedAttempts >= 8) return go('/staff-login.html?status=locked');
  if (!/^\d{6}$/.test(pin) || !crypto.timingSafeEqual(Buffer.from(pin), Buffer.from(configured))) {
    failedAttempts++;
    return go('/staff-login.html?status=invalid' + retry);
  }
  failedAttempts = 0;
  for (const [token, expires] of staffSessions) {
    if (expires <= now) staffSessions.delete(token);
  }
  const token = crypto.randomBytes(32).toString('hex');
  staffSessions.set(token, now + sessionDuration);
  const next = form.get('next') === 'menu' ? '/staff-menu.html' : '/staff.html';
  return go(next, {'Set-Cookie': `panda_staff=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800`});
}
const types = {html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', png: 'image/png'};

function readMenu() {
  if (!fs.existsSync(menuPath)) {
    return {revision: 0, dishes: null, additions: [...lunchMenu, ...regularMenu, ...secondMenuPage]};
  }
  const current = JSON.parse(fs.readFileSync(menuPath, 'utf8'));
  if (current.lunchImported && current.regularImported && current.regularChineseImported
    && current.secondPageImported && current.secondPageChineseImported) return current;
  const additions = [...(current.lunchImported ? [] : lunchMenu),
    ...(current.regularImported ? [] : regularMenu),
    ...(current.secondPageImported ? [] : secondMenuPage)];
  const dishes = current.dishes.map(dish => {
    if (dish[0].startsWith('page2-') ? current.secondPageChineseImported : current.regularChineseImported) return dish;
    const name = importedChineseNames.get(dish[0]);
    return name && !dish[5] ? [...dish.slice(0, 5), name] : dish;
  });
  const ids = new Set(dishes.map(dish => dish[0]));
  return {...current, revision: current.revision + 1,
    dishes: [...dishes, ...additions.filter(dish => !ids.has(dish[0]))]};
}

function validMenu(dishes) {
  return Array.isArray(dishes) && dishes.length <= 1000
    && dishes.every(dish => Array.isArray(dish) && dish.length >= 5 && dish.length <= 6
      && typeof dish[0] === 'string' && /^[\w-]{1,80}$/.test(dish[0])
      && typeof dish[1] === 'string' && dish[1].trim() && dish[1].length <= 80
      && typeof dish[2] === 'string' && dish[2].trim() && dish[2].length <= 40
      && typeof dish[3] === 'string' && dish[3].length <= 160
      && Number.isInteger(dish[4]) && dish[4] >= 0 && dish[4] <= 99999
      && (dish[5] === undefined || (typeof dish[5] === 'string' && dish[5].length <= 80)))
    && new Set(dishes.map(dish => dish[0])).size === dishes.length;
}

async function handleRequest(req, res) {
  const route = req.url.split('?')[0];
  const json = (status, body) => res.writeHead(status, {
    'Content-Type': 'application/json', 'Cache-Control': 'no-store',
  }).end(JSON.stringify(body));
  try {
    if (route === '/staff-login' && req.method === 'POST') return await staffLogin(req, res);
    if ((route === '/staff.html' || route === '/staff-menu.html') && !signedIn(req)) {
      const location = route === '/staff-menu.html' ? '/staff-login.html?next=menu' : '/staff-login.html';
      return res.writeHead(302, {Location: location, 'Cache-Control': 'no-store'}).end();
    }
    if (route === '/api/menu') {
      if (req.method === 'GET') return json(200, readMenu());
      if (req.method !== 'PUT') return json(405, {error: 'Method not allowed'});
      if (!signedIn(req)) return json(401, {error: 'Staff sign-in required'});
      if (req.headers['content-type'] !== 'application/json') return json(415, {error: 'Expected JSON'});
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size <= 1024 * 1024) chunks.push(chunk);
      }
      if (size > 1024 * 1024) return json(413, {error: 'Menu is too large'});
      let input;
      try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch { return json(400, {error: 'Invalid JSON'}); }
      if (!validMenu(input?.dishes)) return json(400, {error: 'Invalid menu'});
      const current = readMenu();
      if (input.revision !== current.revision) return json(409, current);
      const updated = {revision: current.revision + 1, dishes: input.dishes,
        lunchImported: true, regularImported: true, regularChineseImported: true, secondPageImported: true, secondPageChineseImported: true};
      fs.writeFileSync(menuPath + '.tmp', JSON.stringify(updated));
      fs.renameSync(menuPath + '.tmp', menuPath);
      return json(200, updated);
    }
    const file = route === '/' ? 'index.html' : route.slice(1);
    if (req.method !== 'GET' || !/^[a-z0-9-]+\.(html|js|css|png)$/.test(file)) {
      return res.writeHead(404).end();
    }
    const location = path.join(__dirname, 'public', file);
    if (!fs.existsSync(location)) return res.writeHead(404).end();
    return res.writeHead(200, {
      'Content-Type': types[path.extname(file).slice(1)], 'Cache-Control': file.startsWith('staff') ? 'no-store' : 'no-cache',
    }).end(fs.readFileSync(location));
  } catch {
    return json(500, {error: 'Could not read or save menu'});
  }
}

if (require.main === module) {
  http.createServer(handleRequest).listen(4173, '127.0.0.1', () => {
    console.log('Panda Bistro is running at http://127.0.0.1:4173/');
  });
}

module.exports = {handleRequest};
