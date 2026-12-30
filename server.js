// Gașca la Istanbul: server mic, fără dependențe (Node 18+).
// Ține datele într-un fișier JSON, le trimite în timp real prin SSE și servește aplicația din ./public.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = +process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const GROUP_CODE = (process.env.GROUP_CODE || '').trim();          // gol = fără cod
const ADMIN_CODE = (process.env.ADMIN_CODE || '').trim();          // codul organizatorului pentru Setări; gol = oricine
const ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean); // gol = aceeași adresă + orice
const MAX_BODY = 64 * 1024, MAX_ITEMS = 5000;
const PHOTO_DIR = path.join(DATA_DIR, 'photos');
const MAX_PHOTO = 6 * 1024 * 1024, MAX_PHOTO_FILES = 6000;
const MAX_PHOTO_BYTES = (+process.env.MAX_MEDIA_GB || 15) * 1024 * 1024 * 1024;   // poze + video, în total
const MAX_VIDEO = (+process.env.MAX_VIDEO_MB || 500) * 1024 * 1024, CHUNK_MAX = 9 * 1024 * 1024;
const VIDEO_EXT = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };
const uploads = new Map();   // video în curs de încărcare: id -> { next, size, ext }
const KEY = /^[A-Za-z0-9_-]{1,64}$/;

// ---------- date ----------
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(PHOTO_DIR, { recursive: true });
let photoFiles = 0, photoBytes = 0;
for (const f of fs.readdirSync(PHOTO_DIR)) { if (f.endsWith('.part')) { try { fs.unlinkSync(path.join(PHOTO_DIR, f)); } catch (e) {} continue; } try { photoBytes += fs.statSync(path.join(PHOTO_DIR, f)).size; photoFiles++; } catch (e) {} }
let db = {};
if (fs.existsSync(DB_FILE)) {
  try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch (e) { console.error('db.json stricat, îl păstrez ca db.broken.json'); fs.copyFileSync(DB_FILE, DB_FILE + '.broken.json'); db = {}; }
} else {
  db = seed();
  saveNow();
}
let saveTimer = null;
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 300); }
function saveNow() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db));
  fs.renameSync(tmp, DB_FILE);
}
function count() { return Object.values(db).reduce((n, c) => n + Object.keys(c).length, 0); }
function all() { const out = []; for (const col in db) for (const id in db[col]) out.push({ col, id, data: db[col][id] }); return out; }

// ---------- timp real ----------
const clients = new Set();
function broadcast(msg) {
  const line = 'data: ' + JSON.stringify(msg) + '\n\n';
  for (const res of clients) res.write(line);
}
setInterval(() => { for (const res of clients) res.write(': ping\n\n'); }, 25000);

// ---------- http ----------
function cors(req, res) {
  const o = req.headers.origin;
  if (o && (ORIGINS.length === 0 || ORIGINS.includes(o))) {
    res.setHeader('Access-Control-Allow-Origin', o);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,X-Group-Code,X-Admin-Code,Range');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
}
function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
const norm = v => { let x = String(v || ''); try { x = decodeURIComponent(x); } catch (e) {} return x.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase(); };   // fără diacritice, spații sau majuscule
function same(a, b) { return crypto.timingSafeEqual(crypto.createHash('sha256').update(norm(a)).digest(), crypto.createHash('sha256').update(norm(b)).digest()); }
function okCode(req, url) {
  if (!GROUP_CODE) return true;
  const got = req.headers['x-group-code'] || url.searchParams.get('code') || '';
  return GROUP_CODE.split(',').filter(c => c.trim()).some(c => same(got, c));   // mai multe coduri valabile, separate prin virgulă
}
function okAdmin(req) {
  if (!ADMIN_CODE) return true;
  return same(req.headers['x-admin-code'] || '', ADMIN_CODE);
}
const ADMIN_COLS = new Set(['trip']);   // ce poate schimba doar organizatorul
function readBody(req, max = MAX_BODY, raw = false) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > max) { reject(new Error('too_large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { const b = Buffer.concat(chunks); resolve(raw ? b : b.toString('utf8')); });
    req.on('error', reject);
  });
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/' || !path.extname(p)) p = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': ['/index.html', '/config.js', '/sw.js', '/manifest.webmanifest'].includes(p) ? 'no-cache' : 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
    res.end(buf);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  cors(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (!url.pathname.startsWith('/api/')) return serveStatic(req, res, url);

  if (url.pathname === '/api/health') return send(res, 200, { ok: true, items: count(), clients: clients.size, photos: Math.floor(photoFiles / 2), photoMB: Math.round(photoBytes / 1048576) });
  if (!okCode(req, url)) return send(res, 401, { error: 'cod_gresit' });

  if (url.pathname === '/api/items' && req.method === 'GET') return send(res, 200, all());
  if (url.pathname === '/api/admin' && req.method === 'GET') return send(res, 200, { required: !!ADMIN_CODE, ok: okAdmin(req) });

  if (url.pathname === '/api/events' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 3000\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }


  // ---------- poze ----------
  const ph = url.pathname.match(/^\/api\/photos\/([A-Za-z0-9_-]{1,64})(?:\/(full|thumb|video))?$/);
  if (ph) {
    const [id, kind] = [ph[1], ph[2]];
    const file = k => path.join(PHOTO_DIR, id + '_' + k + '.jpg');
    const videoFile = () => { for (const e in VIDEO_EXT) { const f = path.join(PHOTO_DIR, id + '_video.' + e); if (fs.existsSync(f)) return [f, e]; } return null; };
    // ---- video: redare cu Range (iPhone are nevoie de el) ----
    if (req.method === 'GET' && kind === 'video') {
      const v = videoFile(); if (!v) { res.writeHead(404); return res.end(); }
      const [f, ext] = v, size = fs.statSync(f).size, rg = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
      const head = { 'Content-Type': VIDEO_EXT[ext], 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' };
      if (rg) {
        let start = rg[1] === '' ? Math.max(0, size - (+rg[2] || 0)) : +rg[1], end = rg[1] !== '' && rg[2] !== '' ? Math.min(+rg[2], size - 1) : size - 1;
        if (start >= size || start > end) { res.writeHead(416, { 'Content-Range': 'bytes */' + size }); return res.end(); }
        res.writeHead(206, { ...head, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
        return fs.createReadStream(f, { start, end }).pipe(res);
      }
      res.writeHead(200, { ...head, 'Content-Length': size });
      return fs.createReadStream(f).pipe(res);
    }
    // ---- video: încărcare în bucăți (merge și pe internet slab de telefon) ----
    if (req.method === 'PUT' && kind === 'video') {
      const part = +url.searchParams.get('part'), parts = +url.searchParams.get('parts'), ext = String(url.searchParams.get('ext') || '').toLowerCase();
      if (!Number.isInteger(part) || !Number.isInteger(parts) || part < 0 || parts < 1 || part >= parts || !VIDEO_EXT[ext]) return send(res, 400, { error: 'parametri_video' });
      let buf;
      try { buf = await readBody(req, CHUNK_MAX, true); } catch (e) { return send(res, 413, { error: 'bucata_prea_mare' }); }
      const tmp = path.join(PHOTO_DIR, id + '_video.part');
      let u = uploads.get(id);
      if (part === 0) {
        const isMp4 = buf.length > 12 && buf.toString('latin1', 4, 8) === 'ftyp', isWebm = buf.length > 4 && buf.readUInt32BE(0) === 0x1A45DFA3;
        if (!(isMp4 || isWebm)) return send(res, 415, { error: 'format_video_necunoscut' });
        if (videoFile() || (!u && photoFiles >= MAX_PHOTO_FILES)) return send(res, 409, { error: 'video_exista' });
        fs.writeFileSync(tmp, buf); u = { next: 1, size: buf.length, ext }; uploads.set(id, u);
      } else {
        if (!u || u.ext !== ext) return send(res, 409, { error: 'incarcare_necunoscuta', next: 0 });
        if (part < u.next) return send(res, 200, { ok: true, next: u.next });            // bucată trimisă de două ori
        if (part !== u.next) return send(res, 409, { error: 'ordine', next: u.next });
        if (u.size + buf.length > MAX_VIDEO) { uploads.delete(id); try { fs.unlinkSync(tmp); } catch (e) {} return send(res, 413, { error: 'video_prea_mare' }); }
        if (photoBytes + u.size + buf.length > MAX_PHOTO_BYTES) { uploads.delete(id); try { fs.unlinkSync(tmp); } catch (e) {} return send(res, 507, { error: 'spatiu_plin' }); }
        fs.appendFileSync(tmp, buf); u.size += buf.length; u.next++;
      }
      if (part === parts - 1) { fs.renameSync(tmp, path.join(PHOTO_DIR, id + '_video.' + ext)); photoBytes += u.size; photoFiles++; uploads.delete(id); return send(res, 200, { ok: true, done: true, size: u.size }); }
      return send(res, 200, { ok: true, next: u.next });
    }
    if (req.method === 'GET' && kind) {
      return fs.stat(file(kind), (err, st) => {
        if (err) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': st.size, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
        fs.createReadStream(file(kind)).pipe(res);
      });
    }
    if (req.method === 'PUT' && kind) {
      let buf;
      try { buf = await readBody(req, MAX_PHOTO, true); } catch (e) { return send(res, 413, { error: 'poza_prea_mare' }); }
      if (buf.length < 4 || buf[0] !== 0xFF || buf[1] !== 0xD8 || buf[2] !== 0xFF) return send(res, 415, { error: 'doar_jpeg' });
      let old = 0; try { old = fs.statSync(file(kind)).size; } catch (e) {}
      if (!old && photoFiles >= MAX_PHOTO_FILES) return send(res, 507, { error: 'prea_multe_poze' });
      if (photoBytes - old + buf.length > MAX_PHOTO_BYTES) return send(res, 507, { error: 'spatiu_plin' });
      fs.writeFileSync(file(kind), buf);
      photoBytes += buf.length - old; if (!old) photoFiles++;
      return send(res, 200, { ok: true });
    }
    if (req.method === 'DELETE' && !kind) {
      const vf = videoFile(); const files = [file('full'), file('thumb')].concat(vf ? [vf[0]] : []);
      for (const f of files) { try { const sz = fs.statSync(f).size; fs.unlinkSync(f); photoBytes -= sz; photoFiles--; } catch (e) {} }
      try { fs.unlinkSync(path.join(PHOTO_DIR, id + '_video.part')); } catch (e) {} uploads.delete(id);
      if (db.photos) { delete db.photos[id]; if (!Object.keys(db.photos).length) delete db.photos; save(); }
      broadcast({ type: 'del', col: 'photos', id });
      return send(res, 200, { ok: true });
    }
    return send(res, 405, { error: 'metoda' });
  }

  const m = url.pathname.match(/^\/api\/items\/([^/]+)\/([^/]+)$/);
  if (m) {
    const [col, id] = [m[1], m[2]];
    if (!KEY.test(col) || !KEY.test(id)) return send(res, 400, { error: 'cheie_invalida' });
    if (ADMIN_COLS.has(col) && req.method !== 'GET' && !okAdmin(req)) return send(res, 403, { error: 'doar organizatorul poate schimba setările' });
    if (req.method === 'PUT') {
      let body;
      try { body = JSON.parse(await readBody(req)); } catch (e) { return send(res, e.message === 'too_large' ? 413 : 400, { error: e.message === 'too_large' ? 'prea_mare' : 'json_invalid' }); }
      const data = body && body.data;
      if (!data || typeof data !== 'object' || Array.isArray(data)) return send(res, 400, { error: 'data_lipsa' });
      const isNew = !(db[col] && db[col][id]);
      if (isNew && count() >= MAX_ITEMS) return send(res, 507, { error: 'prea_multe' });
      (db[col] = db[col] || {})[id] = data; save();
      broadcast({ type: 'put', col, id, data });
      return send(res, 200, { ok: true });
    }
    if (req.method === 'DELETE') {
      if (db[col]) { delete db[col][id]; if (!Object.keys(db[col]).length) delete db[col]; save(); }
      broadcast({ type: 'del', col, id });
      return send(res, 200, { ok: true });
    }
  }
  send(res, 404, { error: 'nu_exista' });
});

server.listen(PORT, () => console.log(`Gașca la Istanbul pe :${PORT} · cod grup: ${GROUP_CODE ? 'da' : 'nu'} · cod organizator: ${ADMIN_CODE ? 'da' : 'nu'} · ${count()} înregistrări`));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { clearTimeout(saveTimer); saveNow(); process.exit(0); });

function seed() {
  const people = Array.from({ length: 13 }, (_, i) => ({ id: 'p' + (i + 1), name: 'Persoana ' + (i + 1) }));
  return {
    trip: { settings: { name: 'Gașca la Istanbul', start: '', end: '', hotel: '', hotelAddr: '', rates: { TRY: 0.093, EUR: 5.33 }, people } },
    places: {
      hagia: { name: 'Hagia Sophia', cat: 'De văzut', note: 'Sultanahmet, lângă Moscheea Albastră' },
      blue: { name: 'Moscheea Albastră', cat: 'De văzut', note: 'Sultanahmet' },
      topkapi: { name: 'Palatul Topkapı', cat: 'De văzut', note: '' },
      bazar: { name: 'Marele Bazar', cat: 'Cumpărături', note: 'Prețurile se negociază' },
      spice: { name: 'Bazarul Egiptean', cat: 'Cumpărături', note: 'Condimente, rahat, ceai' },
      galata: { name: 'Turnul Galata', cat: 'De văzut', note: '' },
      istiklal: { name: 'Strada İstiklal', cat: 'Seara', note: 'Pornind din Taksim' },
      bosfor: { name: 'Croazieră pe Bosfor de la Eminönü', cat: 'De văzut', note: '' }
    }
  };
}
