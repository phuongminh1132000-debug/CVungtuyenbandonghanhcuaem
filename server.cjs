const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const production = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT || 4175);
const publicOrigin = production ? new URL(process.env.PUBLIC_ORIGIN || 'invalid:') : null;
if (production && (publicOrigin.protocol !== 'https:' || !publicOrigin.host ||
    publicOrigin.pathname !== '/' || publicOrigin.search || publicOrigin.hash)) {
  throw new Error('Production requires PUBLIC_ORIGIN=https://your-domain.example');
}
if (production && !process.env.CV_PASSWORD) {
  throw new Error('Production requires CV_PASSWORD from the host secret manager.');
}
if (process.env.CV_PASSWORD && (process.env.CV_PASSWORD.length < 12 ||
    Buffer.byteLength(process.env.CV_PASSWORD) > 256)) {
  throw new Error('CV_PASSWORD must be at least 12 characters and at most 256 bytes.');
}

const stateDir = path.join(__dirname, '.private-state');
const stateFile = path.join(stateDir, 'credential.json');
// Chỉ các đường dẫn trong danh sách files và hai tệp giao diện đăng nhập được phục vụ.
const privateDir = __dirname;
const publicDir = __dirname;
const cookieName = production ? '__Host-cv_session' : 'cv_session';
const sessionMs = 8 * 60 * 60 * 1000;
const sessions = new Map();
const attempts = new Map();
const windowMs = 5 * 60 * 1000;
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/profile.js', ['profile.js', 'text/javascript; charset=utf-8']],
  ['/portrait.jpg', ['portrait.jpg', 'image/jpeg']],
  ['/music.mp3', ['music.mp3', 'audio/mpeg']]
]);

function derive(password, salt) {
  return crypto.scryptSync(password, Buffer.from(salt, 'hex'), 64);
}
function makeCredential(password) {
  const salt = crypto.randomBytes(32).toString('hex');
  return { salt, hash: derive(password, salt).toString('hex') };
}
let credential = process.env.CV_PASSWORD ? makeCredential(process.env.CV_PASSWORD) : null;
if (!credential && fs.existsSync(stateFile)) {
  credential = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  if (!/^[a-f0-9]{64}$/.test(credential.salt) || !/^[a-f0-9]{128}$/.test(credential.hash)) {
    throw new Error('Invalid local credential file.');
  }
}
function verify(password) {
  if (!credential || typeof password !== 'string' || Buffer.byteLength(password) > 256) return false;
  return crypto.timingSafeEqual(derive(password, credential.salt), Buffer.from(credential.hash, 'hex'));
}
function validPassword(password) {
  return typeof password === 'string' && password.length >= 12 && Buffer.byteLength(password) <= 256;
}
function headers(res) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
    "img-src 'self' data:; media-src 'self' data:; object-src 'none'; " +
    "base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  if (production) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
}
function reply(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type });
  res.end(body);
}
function redirect(res, location) {
  res.writeHead(303, { Location: location });
  res.end();
}
function cookie(req) {
  const part = (req.headers.cookie || '').split(';').map(x => x.trim())
    .find(x => x.startsWith(cookieName + '='));
  return part ? part.slice(cookieName.length + 1) : '';
}
function authenticated(req) {
  const token = cookie(req);
  const expiry = sessions.get(token);
  if (!expiry || expiry <= Date.now()) {
    if (expiry) sessions.delete(token);
    return false;
  }
  return true;
}
function setSession(res) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, Date.now() + sessionMs);
  res.setHeader('Set-Cookie', cookieName + '=' + token +
    '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + sessionMs / 1000 +
    (production ? '; Secure' : ''));
}
function clearSession(req, res) {
  sessions.delete(cookie(req));
  res.setHeader('Set-Cookie', cookieName + '=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0' +
    (production ? '; Secure' : ''));
}
function allowedHost(req) {
  const host = req.headers.host || '';
  if (production) return host === publicOrigin.host;
  const actualPort = server.address().port;
  return host === '127.0.0.1:' + actualPort || host === 'localhost:' + actualPort;
}
function sameOrigin(req) {
  const expected = production ? publicOrigin.origin : 'http://' + req.headers.host;
  return req.headers.origin === expected;
}
function limited(req) {
  const key = req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  let item = attempts.get(key);
  if (!item || item.until <= now) {
    item = { count: 0, until: now + windowMs };
    attempts.set(key, item);
  }
  item.count++;
  return item.count > 10;
}
function readForm(req) {
  return new Promise((resolve, reject) => {
    if (!(req.headers['content-type'] || '').startsWith('application/x-www-form-urlencoded')) {
      reject(new Error('Invalid content type'));
      req.resume();
      return;
    }
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size <= 4096) chunks.push(chunk);
    });
    req.on('end', () => size > 4096 ? reject(new Error('Too large')) :
      resolve(new URLSearchParams(Buffer.concat(chunks).toString('utf8'))));
    req.on('error', reject);
  });
}
function authPage(setup, message = '') {
  const title = setup ? 'Thiết lập mật khẩu' : 'Một lá thư dành cho bạn';
  const fields = setup
    ? '<label for="password">Mật khẩu mới</label><input id="password" name="password" type="password" minlength="12" maxlength="128" autocomplete="new-password" required>' +
      '<label for="confirm">Nhập lại mật khẩu</label><input id="confirm" name="confirm" type="password" minlength="12" maxlength="128" autocomplete="new-password" required>'
    : '<label for="password">Mật khẩu mở thư</label><input id="password" name="password" type="password" maxlength="128" autocomplete="current-password" required>';
  return '<!doctype html><html lang="vi"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>CVungtuyenbandonghanhcuaem | ' + title + '</title><link rel="stylesheet" href="/auth.css"><script src="/auth.js" defer></script></head><body>' +
    '<main class="auth"><div class="letter-art" aria-hidden="true"><div class="envelope"><div class="paper"><i></i><i></i><i></i></div><div class="fold"></div><div class="seal"></div></div></div>' +
    '<div class="brand">CVungtuyenbandonghanhcuaem</div><h1>' + title + '</h1>' +
    '<p>' + (setup ? 'Tạo mật khẩu ít nhất 12 ký tự cho bản xem trước trên máy này.' :
      'Nhập mật khẩu bạn đã nhận để mở thư và xem hồ sơ.') + '</p>' +
    (message ? '<p class="error" role="alert">' + message + '</p>' : '') +
    '<form method="post" action="' + (setup ? '/setup' : '/login') + '">' + fields +
    '<button type="submit">' + (setup ? 'Tạo mật khẩu và mở thư' : 'Mở thư') +
    '</button></form></main></body></html>';
}
function sendFile(req, res, filename, type) {
  let stat;
  try { stat = fs.statSync(filename); } catch { return reply(res, 404, 'Không tìm thấy.'); }
  const range = req.headers.range;
  if (range && type === 'audio/mpeg') {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2])) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + stat.size }); return res.end();
    }
    let start = match[1] ? Number(match[1]) : Math.max(0, stat.size - Number(match[2]));
    let end = match[1] && match[2] ? Number(match[2]) : stat.size - 1;
    end = Math.min(end, stat.size - 1);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= stat.size) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + stat.size }); return res.end();
    }
    res.writeHead(206, { 'Content-Type': type, 'Accept-Ranges': 'bytes',
      'Content-Range': 'bytes ' + start + '-' + end + '/' + stat.size,
      'Content-Length': end - start + 1 });
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(filename, { start, end }).pipe(res);
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': stat.size,
    ...(type === 'audio/mpeg' ? { 'Accept-Ranges': 'bytes' } : {}) });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(filename).pipe(res);
}

const server = http.createServer(async (req, res) => {
  headers(res);
  try {
    if (!allowedHost(req)) return reply(res, 400, 'Invalid host.');
    const pathname = new URL(req.url, 'http://local').pathname;
    if (req.method === 'POST') {
      if (!sameOrigin(req)) return reply(res, 403, 'Yêu cầu không hợp lệ.');
      if (!['/login', '/setup', '/logout'].includes(pathname)) return reply(res, 404, 'Không tìm thấy.');
      if (pathname === '/logout') {
        clearSession(req, res);
        return redirect(res, '/login');
      }
      if (limited(req)) return reply(res, 429, 'Quá nhiều lần thử. Vui lòng thử lại sau 5 phút.');
      const form = await readForm(req);
      const password = form.get('password');
      if (pathname === '/setup') {
        if (production || credential) return reply(res, 403, 'Không thể thiết lập tại đây.');
        if (!validPassword(password) || password !== form.get('confirm')) {
          return reply(res, 400, authPage(true, 'Mật khẩu cần ít nhất 12 ký tự và hai lần nhập phải giống nhau.'), 'text/html; charset=utf-8');
        }
        const next = makeCredential(password);
        fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
        fs.writeFileSync(stateFile, JSON.stringify(next), { flag: 'wx', mode: 0o600 });
        credential = next;
      } else if (!verify(password)) {
        return reply(res, 401, authPage(!credential, 'Mật khẩu chưa đúng.'), 'text/html; charset=utf-8');
      }
      attempts.delete(req.socket.remoteAddress || 'unknown');
      setSession(res);
      return redirect(res, '/');
    }
    if (!['GET', 'HEAD'].includes(req.method)) return reply(res, 405, 'Method not allowed.');
    if (pathname === '/auth.css') return sendFile(req, res, path.join(publicDir, 'auth.css'), 'text/css; charset=utf-8');
    if (pathname === '/auth.js') return sendFile(req, res, path.join(publicDir, 'auth.js'), 'text/javascript; charset=utf-8');
    if (pathname === '/login') {
      if (authenticated(req)) return redirect(res, '/');
      return reply(res, 200, authPage(!credential && !production), 'text/html; charset=utf-8');
    }
    if (pathname === '/' && !authenticated(req)) {
      return reply(res, 200, authPage(!credential && !production), 'text/html; charset=utf-8');
    }
    const file = files.get(pathname);
    if (!file) return reply(res, 404, 'Không tìm thấy.');
    if (!authenticated(req)) return reply(res, 401, 'Vui lòng đăng nhập.');
    return sendFile(req, res, path.join(privateDir, file[0]), file[1]);
  } catch {
    if (!res.headersSent) reply(res, 400, 'Không thể xử lý yêu cầu.');
    else res.destroy();
  }
});
server.requestTimeout = 15000;
server.headersTimeout = 10000;
setInterval(() => {
  const now = Date.now();
  for (const [key, expiry] of sessions) if (expiry <= now) sessions.delete(key);
  for (const [key, item] of attempts) if (item.until <= now) attempts.delete(key);
}, 60000).unref();
server.listen(port, production ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(production ? 'Protected CV server ready.' :
    'Mở http://127.0.0.1:' + server.address().port + ' để thiết lập hoặc đăng nhập.');
});
