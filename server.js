'use strict';
// Máy chủ nhỏ chạy trên chính máy người dùng, chỉ nghe 127.0.0.1. Không cần cài gói npm nào.
const http = require('http');
const net = require('net');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');
const { taoMuseApi } = require('./muse_api');
const CongThuc = require('./public/cong-thuc');

const GOC = __dirname;
const PHIEN_BAN = require('./package.json').version;
let CONG = Number(process.env.MUSEE_PORT) || 47920;
// Gói tải về (có runtime/): dữ liệu nằm ngoài thư mục app, thay bản mới hay xoá thư mục cũ đều không mất.
const LA_GOI = fs.existsSync(path.join(GOC, 'runtime', 'node.exe')) && Boolean(process.env.LOCALAPPDATA);
const DATA = path.resolve(process.env.MUSEE_DATA_DIR || (LA_GOI ? path.join(process.env.LOCALAPPDATA, 'MUSEE TOOL') : path.join(GOC, 'data')));
const KHO_MAC_DINH = LA_GOI ? path.join(os.homedir(), 'Videos', 'MUSEE TOOL') : path.join(GOC, 'library');
const TEP_CAI_DAT = path.join(DATA, 'cai-dat.json');
const TEP_NGACH = path.join(DATA, 'ngach-rieng.json');
const MAY_API = 'https://muse.careflow-demo.online';
const TOI_DA_THAN = 2 * 1024 * 1024;
const TEP_MA = ['server.js', 'muse_api.js', 'public/cong-thuc.js', 'cong-thuc/khung.json', 'cong-thuc/ngach-mau.json', 'lien-ket.json'];
const TRANG = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/cong-thuc.js': ['cong-thuc.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/logo.svg': ['logo.svg', 'image/svg+xml'],
};
const loi = (ma, chu) => Object.assign(new Error(chu), { http: ma });

// Thiếu tệp thì dùng giá trị mặc định; tệp có mà hỏng thì báo lỗi, không ghi đè.
function docJson(tep, macDinh) {
  let tho;
  try { tho = fs.readFileSync(tep, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return macDinh; throw e; }
  try { return JSON.parse(tho.replace(/^\uFEFF/, '')); } catch { throw loi(500, `Tệp ${path.basename(tep)} bị hỏng, app không ghi đè. Hãy kiểm tệp đó trong thư mục data.`); }
}
function ghiJson(tep, du) {
  fs.mkdirSync(path.dirname(tep), { recursive: true });
  const tam = `${tep}.${process.pid}.tmp`;
  fs.writeFileSync(tam, JSON.stringify(du, null, 2), 'utf8');
  fs.renameSync(tam, tep);
}

// ---------- cài đặt ----------
const caiDat = () => ({ mayChu: MAY_API, thuMucVideo: '', ...docJson(TEP_CAI_DAT, {}) });
const thuVien = () => path.resolve(process.env.MUSEE_LIB_DIR || caiDat().thuMucVideo || KHO_MAC_DINH);

function luuCaiDat(b) {
  let cu, hong = false;
  try { cu = caiDat(); } catch (e) {
    if (!String(b.mayChu || '').trim()) throw loi(400, `${e.message} Hoặc nhập lại địa chỉ máy chủ API rồi bấm Lưu, tệp hỏng sẽ được giữ thành bản riêng.`);
    cu = { mayChu: '', thuMucVideo: '' }; hong = true;
  }
  const moi = { mayChu: String(b.mayChu ?? cu.mayChu).trim() || MAY_API, thuMucVideo: String(b.thuMucVideo ?? cu.thuMucVideo).trim() };
  let u;
  try { u = new URL(moi.mayChu); } catch { throw loi(400, 'Địa chỉ máy chủ API không hợp lệ'); }
  // API Key được gửi tới địa chỉ này nên bắt buộc https, trừ máy chủ thử trên chính máy này
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && u.hostname === '127.0.0.1')) throw loi(400, 'Địa chỉ máy chủ API phải bắt đầu bằng https://');
  moi.mayChu = u.origin;
  if (moi.thuMucVideo) {
    if (!path.isAbsolute(moi.thuMucVideo)) throw loi(400, 'Hãy ghi đường dẫn đầy đủ của thư mục video');
    try { fs.mkdirSync(moi.thuMucVideo, { recursive: true }); } catch (e) { throw loi(400, `Không dùng được thư mục này (${e.code})`); }
  }
  if (hong) fs.copyFileSync(TEP_CAI_DAT, path.join(DATA, `cai-dat-hong-${Date.now()}.json`));
  ghiJson(TEP_CAI_DAT, moi);
  return moi;
}

// ---------- liên kết ngoài: đổi ở lien-ket.json, để trống url thì app ẩn nút ----------
const MUA_KEY = docJson(path.join(GOC, 'lien-ket.json'), {}).muaKey || {};
if (!/^https:\/\//.test(MUA_KEY.url || '')) MUA_KEY.url = '';

// ---------- ngách và công thức ----------
const KHUNG = docJson(path.join(GOC, 'cong-thuc', 'khung.json'));
const MAU = docJson(path.join(GOC, 'cong-thuc', 'ngach-mau.json')).niches;
function ngachRieng() {
  const so = docJson(TEP_NGACH, { niches: [] });
  if (!so || !Array.isArray(so.niches)) throw loi(500, 'Tệp ngach-rieng.json sai cấu trúc, app không ghi đè. Hãy kiểm tệp đó trong thư mục data.');
  return so;
}

// Chỉ nhận đúng các trường của công thức, cắt độ dài; tệp nhập từ người khác không mang theo gì lạ.
function chuanNgach(n) {
  const chu = (s, dai) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, dai);
  if (!n || typeof n !== 'object') throw loi(400, 'Ngách không hợp lệ');
  const name = chu(n.name, 80);
  if (!name) throw loi(400, 'Hãy đặt tên ngách');
  if (!Array.isArray(n.sceneSuggestions) || !n.sceneSuggestions.length || n.sceneSuggestions.length > 60) throw loi(400, 'Ngách cần từ 1 đến 60 cảnh gợi ý');
  const ma = (ds, id) => (ds.some((x) => x.id === id) ? id : ds[0].id);
  return {
    name,
    prefix: chu(n.prefix, 4).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'NR',
    styleRule: chu(n.styleRule, 1000) || KHUNG.phongCach[0].styleRule,
    sceneSuggestions: n.sceneSuggestions.map((c, i) => {
      const x = { title: chu(c && c.title, 120) || `Cảnh ${i + 1}` };
      for (const t of CongThuc.TRUONG_CANH) x[t] = chu(c && c[t], 600);
      if (!x.action) throw loi(400, `Cảnh ${i + 1} chưa có hành động chính`);
      x.angle = ma(KHUNG.cameraAngles, c.angle);
      x.move = ma(KHUNG.cameraMovements, c.move);
      x.light = ma(KHUNG.lightingStyles, c.light);
      return x;
    }),
  };
}
// Có id thì sửa ngách riêng đó, không có id thì thêm mới.
function luuNgach(b) {
  if (b.id) {
    const so = ngachRieng();
    const n = so.niches.find((x) => x.id === b.id);
    if (!n) throw loi(404, 'Không tìm thấy ngách riêng này');
    Object.assign(n, chuanNgach(b.niche));
    ghiJson(TEP_NGACH, so);
    return { ids: [n.id] };
  }
  const vao = Array.isArray(b.niches) ? b.niches : [b.niche];
  if (!vao.length || vao.length > 50) throw loi(400, 'Mỗi lần nhập từ 1 đến 50 ngách');
  const moi = vao.map(chuanNgach); // hỏng một ngách thì không lưu ngách nào
  const so = ngachRieng();
  const them = moi.map((n) => ({ id: `rieng-${crypto.randomBytes(5).toString('hex')}`, ...n }));
  so.niches.push(...them);
  ghiJson(TEP_NGACH, so);
  return { ids: them.map((n) => n.id) };
}
// Chỉ chạy khi người dùng bấm Xoá.
function xoaNgach(id) {
  const so = ngachRieng();
  const con = so.niches.filter((n) => n.id !== id);
  if (con.length === so.niches.length) throw loi(404, 'Không tìm thấy ngách riêng này');
  ghiJson(TEP_NGACH, { ...so, niches: con });
}

// ---------- Muse API ----------
const museApi = taoMuseApi({ dataDir: DATA, thuVien, mayChu: () => caiDat().mayChu });

// ---------- phục vụ ----------
function guiJson(res, ma, du) {
  res.writeHead(ma, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(du));
}
function docThan(req) {
  return new Promise((ok, hong) => {
    const manh = [];
    let tong = 0;
    req.on('data', (c) => { tong += c.length; if (tong <= TOI_DA_THAN) manh.push(c); });
    req.on('end', () => {
      if (tong > TOI_DA_THAN) return hong(loi(413, 'Dữ liệu gửi lên quá lớn'));
      try { return ok(JSON.parse(Buffer.concat(manh).toString('utf8') || '{}') || {}); } catch { return hong(loi(400, 'JSON không hợp lệ')); }
    });
    req.on('error', hong);
  });
}
// Chỉ đọc clip do app tải về, có tên trong sổ việc.
function trongKho(tep) {
  const p = path.resolve(String(tep || ''));
  return p.toLowerCase().endsWith('.mp4') && museApi.laClip(p) && fs.existsSync(p) ? p : '';
}
function guiVideo(req, res, id) {
  const tep = trongKho(Buffer.from(String(id || ''), 'base64url').toString('utf8'));
  if (!tep) return guiJson(res, 404, { ok: false, error: 'Không tìm thấy video' });
  const co = fs.statSync(tep).size;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let dau = 0, cuoi = co - 1;
  if (m && (m[1] || m[2])) {
    if (m[1]) { dau = Number(m[1]); if (m[2]) cuoi = Math.min(cuoi, Number(m[2])); } else dau = Math.max(0, co - Number(m[2]));
    if (dau > cuoi) { res.writeHead(416, { 'Content-Range': `bytes */${co}` }); return res.end(); }
    res.writeHead(206, { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${dau}-${cuoi}/${co}`, 'Content-Length': cuoi - dau + 1 });
  } else res.writeHead(200, { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': co });
  const doc = fs.createReadStream(tep, { start: dau, end: cuoi });
  doc.on('error', () => res.destroy());
  res.on('close', () => doc.destroy());
  return doc.pipe(res);
}
function moThuMuc(tep) {
  const p = tep ? trongKho(tep) : '';
  if (tep && !p) throw loi(404, 'Không tìm thấy tệp');
  if (!p) fs.mkdirSync(thuVien(), { recursive: true });
  spawn('explorer.exe', p ? ['/select,', p] : [thuVien()], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
}

// Chặn trang web lạ gọi vào app (đổi tên miền trỏ về máy, gửi chéo trang).
function duocGoi(req) {
  const cong = server.address() ? server.address().port : CONG;
  const nha = [`127.0.0.1:${cong}`, `localhost:${cong}`];
  if (!nha.includes(String(req.headers.host || '').toLowerCase())) return false;
  const nguon = req.headers.origin;
  if (nguon && !nha.some((h) => nguon === `http://${h}`)) return false;
  return req.method === 'GET' || /^application\/json\b/i.test(req.headers['content-type'] || '');
}

const server = http.createServer(async (req, res) => {
  try {
    if (!duocGoi(req)) return guiJson(res, 403, { ok: false, error: 'Từ chối: chỉ nhận yêu cầu từ chính app này' });
    const url = new URL(req.url, 'http://127.0.0.1');
    const duong = url.pathname;
    if (duong.startsWith('/api/muse-api/')) return await museApi.xuLy(req, res, url, guiJson);
    if (req.method === 'GET') {
      const t = TRANG[duong];
      if (t) {
        const du = fs.readFileSync(path.join(GOC, 'public', t[0]));
        res.writeHead(200, {
          'Content-Type': t[1], 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
          'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
        });
        return res.end(du);
      }
      if (duong === '/api/status') return guiJson(res, 200, { ok: true, app: 'musee-tool', phienBan: PHIEN_BAN, pid: process.pid, coKhoa: true, muaKey: MUA_KEY });
      if (duong === '/api/presets') {
        let rieng = [], loiNgach = '';
        try { rieng = ngachRieng().niches.map((n) => ({ ...n, rieng: true })); } catch (e) { loiNgach = e.http ? e.message : `Không đọc được ngách riêng (${e.code || e.message})`; }
        return guiJson(res, 200, { ok: true, khung: KHUNG, niches: [...MAU, ...rieng], loiNgach });
      }
      if (duong === '/api/cai-dat') return guiJson(res, 200, { ok: true, caiDat: caiDat(), thuMucDangDung: thuVien() });
      if (duong === '/api/media') return guiVideo(req, res, url.searchParams.get('id'));
    }
    if (req.method === 'POST') {
      if (duong === '/api/nap_lai_ma') return napLaiMa(res);
      const b = await docThan(req);
      if (duong === '/api/ngach') return guiJson(res, 200, { ok: true, ...luuNgach(b) });
      if (duong === '/api/ngach/xoa') { xoaNgach(String(b.id || '')); return guiJson(res, 200, { ok: true }); }
      if (duong === '/api/cai-dat') return guiJson(res, 200, { ok: true, caiDat: luuCaiDat(b) });
      if (duong === '/api/tat') return tatApp(res);
      if (duong === '/api/open-folder') { moThuMuc(b.path); return guiJson(res, 200, { ok: true }); }
    }
    return guiJson(res, 404, { ok: false, error: 'Không tìm thấy' });
  } catch (e) {
    if (!e.http) console.error(e.message);
    if (res.headersSent) return res.destroy();
    return guiJson(res, e.http || 500, { ok: false, error: e.http ? e.message : 'Lỗi trong app, xem cửa sổ chạy app' });
  }
});

// Sau F5 nạp mã mới, app chạy ẩn không còn cửa sổ để đóng nên cần nút tắt.
function tatApp(res) {
  if (dangNap || museApi.dangBan()) throw loi(409, 'Đang gửi, tải video hoặc nạp mã. Đợi vài giây rồi tắt.');
  museApi.dung();
  res.on('finish', () => process.exit(0));
  return guiJson(res, 200, { ok: true });
}

// ---------- mỗi thư mục dữ liệu chỉ một app được dùng ----------
// Hai app cùng ghi một sổ có thể gửi một việc hai lần. Khoá là một named pipe của Windows: tiến trình tắt kiểu gì thì khoá cũng tự nhả.
fs.mkdirSync(DATA, { recursive: true });
const KHO_THAT = fs.realpathSync.native(DATA).toLowerCase(); // đi qua junction hay ổ gắn chữ cái vẫn ra cùng một thư mục
const ONG = `\\\\.\\pipe\\musee-tool-${crypto.createHash('sha256').update(KHO_THAT).digest('hex').slice(0, 16)}`;
const khoa = net.createServer((s) => { s.on('error', () => {}); s.end(JSON.stringify({ cong: CONG, phienBan: PHIEN_BAN })); });
const giuKhoa = () => new Promise((ok, hong) => {
  const duoc = () => { khoa.off('error', loiKhoa); ok(true); };
  const loiKhoa = (e) => { khoa.off('listening', duoc); if (e.code === 'EADDRINUSE' || e.code === 'EACCES') ok(false); else hong(e); };
  khoa.once('error', loiKhoa);
  khoa.once('listening', duoc);
  khoa.listen(ONG);
});
const hoiAppDangGiu = () => new Promise((ok) => {
  let chu = '';
  const s = net.connect(ONG);
  s.setTimeout(2000, () => s.destroy());
  s.on('data', (d) => { chu += d; });
  s.on('error', () => {});
  s.on('close', () => { try { ok(JSON.parse(chu)); } catch { ok(null); } });
});
const ngu = (ms) => new Promise((ok) => setTimeout(ok, ms));

// ---------- F5: mã đổi thì tự mở tiến trình mới, không đổi thì chỉ tải lại trang ----------
const bamMa = () => { const h = crypto.createHash('sha256'); for (const f of TEP_MA) h.update(fs.readFileSync(path.join(GOC, f))); return h.digest('hex'); };
const BAM_DAU = bamMa();
let dangNap = false;
function napLaiMa(res) {
  if (dangNap) return guiJson(res, 200, { ok: true, mode: 'restart', oldPid: process.pid });
  if (bamMa() === BAM_DAU) return guiJson(res, 200, { ok: true, mode: 'page' });
  if (museApi.dangBan()) return guiJson(res, 200, { ok: true, mode: 'page', hoanNap: true });
  try {
    for (const f of TEP_MA) {
      if (f.endsWith('.json')) JSON.parse(fs.readFileSync(path.join(GOC, f), 'utf8'));
      else execFileSync(process.execPath, ['--check', path.join(GOC, f)], { windowsHide: true, stdio: 'pipe', timeout: 20000 });
    }
  } catch (e) {
    return guiJson(res, 200, { ok: true, mode: 'page', giuBanCu: true, loiMa: String(e.stderr || e.message).slice(0, 300) });
  }
  dangNap = true;
  guiJson(res, 200, { ok: true, mode: 'restart', oldPid: process.pid });
  setTimeout(moLai, 200);
  return null;
}
function congDangMo(cong) {
  return new Promise((ok) => {
    const s = net.connect(cong, '127.0.0.1');
    s.setTimeout(800, () => { s.destroy(); ok(false); });
    s.once('connect', () => { s.destroy(); ok(true); });
    s.once('error', () => ok(false));
  });
}
function moLai() {
  const con = spawn(process.execPath, [__filename], { cwd: GOC, env: { ...process.env, MUSEE_PORT: String(CONG), MUSEE_MO_TRANG: '' }, detached: true, stdio: 'ignore', windowsHide: true });
  let hong = false;
  con.on('error', () => { hong = true; });
  con.on('exit', () => { hong = true; });
  con.unref();
  museApi.dung();
  khoa.close();
  server.close();
  server.closeAllConnections();
  const t0 = Date.now();
  let dangHoi = false;
  const cho = setInterval(async () => {
    if (dangHoi) return null;
    dangHoi = true;
    if (!hong && await congDangMo(CONG)) return process.exit(0);
    dangHoi = false;
    if (!hong && Date.now() - t0 < 25000) return null;
    clearInterval(cho);
    con.kill();
    for (let i = 0; i < 20 && !(await giuKhoa()); i++) await ngu(250);
    if (!khoa.listening) { console.error('Không lấy lại được dữ liệu, app khác đang dùng.'); return process.exit(1); }
    dangNap = false;
    server.listen(CONG, '127.0.0.1');
    return museApi.chay();
  }, 250);
}

const TU_MO = Boolean(process.env.MUSEE_MO_TRANG); // người dùng tự mở app, không phải tiến trình mở lại sau F5
const moTrang = (cong) => { if (process.env.MUSEE_MO_TRANG === '1') spawn('explorer.exe', [`http://127.0.0.1:${cong}`], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); };

let lanThu = 0;
server.on('error', async (e) => {
  if (e.code === 'EADDRINUSE' && TU_MO) {
    // bản 1.0.0 chưa biết khoá dữ liệu: chạy song song có thể cùng ghi một sổ nên phải dừng
    const s = await fetch(`http://127.0.0.1:${CONG}/api/status`, { signal: AbortSignal.timeout(3000) }).then((r) => r.json()).catch(() => null);
    if (s && s.app === 'musee-tool' && !s.coKhoa) {
      console.error(`Bản cũ ${s.phienBan} đang chạy ở http://127.0.0.1:${CONG}. Hãy tắt bản cũ: vào Cài đặt, bấm Tắt app, rồi mở lại tệp này.`);
      return process.exit(1);
    }
  }
  // tự mở mà cổng bận (chương trình khác, hay app của người dùng Windows khác): sang cổng kế
  if (e.code === 'EADDRINUSE' && lanThu++ < (TU_MO ? 10 : 40)) {
    if (TU_MO) CONG += 1;
    return setTimeout(() => server.listen(CONG, '127.0.0.1'), TU_MO ? 0 : 250);
  }
  console.error(e.code === 'EADDRINUSE' ? `Cổng ${CONG} đang có chương trình khác dùng. Đặt biến MUSEE_PORT để đổi cổng.` : e.message);
  return process.exit(1);
});
server.once('listening', () => {
  museApi.chay();
  console.log(`MUSEE TOOL ${PHIEN_BAN} đang chạy: http://127.0.0.1:${CONG}\nCứ thu nhỏ cửa sổ này, đừng đóng. Muốn tắt: vào Cài đặt, bấm Tắt app.`);
  // chay.cmd bật cờ này; tiến trình mở lại khi bấm F5 thì không mở thêm trang
  moTrang(CONG);
});

async function khoiDong() {
  let daXinTat = false;
  for (let i = 0; i < 60; i++) {
    if (await giuKhoa()) return server.listen(CONG, '127.0.0.1');
    const app = TU_MO && !daXinTat ? await hoiAppDangGiu() : null;
    if (app && app.phienBan === PHIEN_BAN) { console.log('App đang chạy sẵn, đã mở trang.'); moTrang(app.cong); return null; }
    if (app) {
      // vừa mở bản khác: tắt bản đang chạy rồi thay chỗ; bản đó đang gửi hay tải video thì để yên
      const r = await fetch(`http://127.0.0.1:${app.cong}/api/tat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(5000) }).catch(() => null);
      if (!r || !r.ok) { console.log(`Bản ${app.phienBan} đang gửi hoặc tải video. Đợi xong rồi mở lại tệp này.`); process.exitCode = 1; return null; }
      daXinTat = true;
    }
    await ngu(250);
  }
  console.error('Một app MUSEE TOOL khác đang dùng thư mục dữ liệu này.');
  return process.exit(1);
}
khoiDong().catch((e) => { console.error(e.message); process.exit(1); });
