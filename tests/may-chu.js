'use strict';
// Máy chủ thật của app trên cổng và thư mục tạm, với API giả.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');
const GOC = path.join(__dirname, '..');
const KEY = 'sk-gia-KHOATHU-9876';
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 32]), Buffer.from('ftypisom'), Buffer.alloc(3000, 7)]);
const nghi = (ms) => new Promise((r) => setTimeout(r, ms));
const congTrong = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
async function cho(viec, ten, ms = 25000) {
  const t = Date.now();
  for (;;) { const x = await viec().catch(() => null); if (x) return x; if (Date.now() - t > ms) throw new Error(`Quá hạn: ${ten}`); await nghi(200); }
}
(async () => {
  const nha = fs.mkdtempSync(path.join(os.tmpdir(), 'musee-kiem-'));
  const app = path.join(nha, 'app');
  for (const f of ['server.js', 'muse_api.js', 'package.json', 'public', 'cong-thuc', 'lien-ket.json']) fs.cpSync(path.join(GOC, f), path.join(app, f), { recursive: true });
  const post = [];
  const kv = http.createServer(async (q, r) => {
    let than = ''; for await (const c of q) than += c;
    const tra = (ma, d) => { r.writeHead(ma, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(d)); };
    if (q.url.startsWith('/clip')) { r.writeHead(200); return r.end(MP4); }
    if (q.headers.authorization !== `Bearer ${KEY}`) return tra(401, { error: 'unauthorized' });
    if (q.method === 'POST') { post.push(JSON.parse(than)); return tra(202, { id: `job-${post.length}`, status: 'queued' }); }
    const m = /^\/v1\/videos\/(.+)$/.exec(q.url);
    if (m) return tra(200, { id: m[1], status: 'done', url: '/clip.mp4' });
    return tra(200, { status: 'active', remaining_videos: 100, total_videos: 100, data: [] });
  });
  await new Promise((r) => kv.listen(0, '127.0.0.1', r));
  const cong = await congTrong();
  const goc = `http://127.0.0.1:${cong}`;
  const p = spawn(process.execPath, [path.join(app, 'server.js')], { cwd: app, windowsHide: true, env: { ...process.env, MUSEE_PORT: cong, MUSEE_DATA_DIR: '', MUSEE_LIB_DIR: '', MUSEE_MO_TRANG: '' } });
  let nhatKy = '', p2 = null;
  p.stdout.on('data', (d) => { nhatKy += d; }); p.stderr.on('data', (d) => { nhatKy += d; });
  const goi = async (d, than, dau = {}) => {
    const r = await fetch(goc + d, than === undefined ? { headers: dau } : { method: 'POST', headers: { 'Content-Type': 'application/json', ...dau }, body: JSON.stringify(than) });
    return { ma: r.status, chu: await r.text(), get du() { return JSON.parse(this.chu); } };
  };
  const tho = (tuyChon) => new Promise((ok, hong) => { const r = http.request({ host: '127.0.0.1', port: cong, ...tuyChon }, (x) => { x.resume(); ok(x.statusCode); }); r.on('error', hong); r.end(tuyChon.than || ''); });
  try {
    await cho(async () => (await goi('/api/status')).ma === 200, 'máy chủ lên');
    // chặn trang lạ
    assert.strictEqual(await tho({ path: '/api/presets', headers: { host: 'evil.example' } }), 403, 'tên miền lạ');
    assert.strictEqual((await goi('/api/ngach', {}, { Origin: 'https://evil.example' })).ma, 403, 'gửi chéo trang');
    assert.strictEqual(await tho({ path: '/api/ngach/xoa', method: 'POST', headers: { 'content-type': 'text/plain' }, than: '{}' }), 403, 'biểu mẫu không phải JSON');
    for (const d of ['/server.js', '/data/muse-api-keys.json', '/..%2fpackage.json', '/muse_api.js']) assert.strictEqual(await tho({ path: d }), 404, d);
    for (const f of [path.join(app, 'package.json'), path.join(app, 'library', 'muse-api', '..', '..', 'package.json')]) assert.strictEqual((await goi(`/api/media?id=${Buffer.from(f).toString('base64url')}`)).ma, 404, 'đọc tệp ngoài kho');
    assert.strictEqual((await goi('/api/open-folder', { path: path.join(app, 'server.js') })).ma, 404, 'mở tệp ngoài kho');
    // bản mới tải về phải trống
    let tt = (await goi('/api/muse-api/trang-thai')).du;
    assert(tt.keys.length === 0 && tt.viec.length === 0, 'không có sẵn key hay video nào');
    // ngách riêng
    const ds = async () => (await goi('/api/presets')).du.niches;
    assert.strictEqual((await ds()).length, 3);
    const mau = (await ds())[0];
    const r = await goi('/api/ngach', { niche: { ...mau, name: '<b>Cà phê</b>', la: 'bỏ', id: 'thien-nhien' } });
    assert.strictEqual(r.ma, 200, r.chu);
    const rieng = (await ds())[3];
    assert(rieng.id !== 'thien-nhien' && rieng.la === undefined && rieng.sceneSuggestions.length === 6, 'chỉ giữ trường của công thức');
    assert.strictEqual((await goi('/api/ngach', { niches: [mau, { name: 'hỏng' }] })).ma, 400, 'một ngách hỏng thì từ chối cả tệp');
    assert.strictEqual((await ds()).length, 4);
    assert.strictEqual((await goi('/api/ngach/xoa', { id: 'thien-nhien' })).ma, 404, 'không xoá được ngách mẫu');
    const ngachSua = { ...rieng, sceneSuggestions: rieng.sceneSuggestions.map((c, i) => (i ? c : { ...c, action: 'da sua' })) };
    assert.strictEqual((await goi('/api/ngach', { id: rieng.id, niche: ngachSua })).ma, 200, 'sửa ngách riêng');
    const sauSua = await ds();
    assert(sauSua.length === 4 && sauSua[3].id === rieng.id && sauSua[3].sceneSuggestions[0].action === 'da sua', 'sửa đúng chỗ, không thêm ngách');
    assert.strictEqual((await goi('/api/ngach', { id: 'thien-nhien', niche: mau })).ma, 404, 'không sửa được ngách mẫu');
    const tepNgach = path.join(app, 'data', 'ngach-rieng.json'), ngachTot = fs.readFileSync(tepNgach);
    for (const h of ['{hong', '{}']) {
      fs.writeFileSync(tepNgach, h);
      const pr = (await goi('/api/presets')).du;
      assert(pr.niches.length === 3 && pr.loiNgach, 'tệp ngách hỏng vẫn còn ba ngách mẫu');
      assert.strictEqual((await goi('/api/ngach', { niche: mau })).ma, 500, 'không ghi đè tệp hỏng');
      assert.strictEqual(fs.readFileSync(tepNgach, 'utf8'), h);
    }
    fs.writeFileSync(tepNgach, ngachTot);
    // cài đặt
    assert.strictEqual((await goi('/api/cai-dat', { mayChu: 'http://evil.example' })).ma, 400, 'không gửi key qua http');
    assert.strictEqual((await goi('/api/cai-dat', { mayChu: `http://127.0.0.1:${kv.address().port}/x` })).ma, 200);
    // tạo video từ đầu tới cuối
    assert.strictEqual((await goi('/api/muse-api/key', { ten: 'Thử', khoa: KEY })).ma, 200);
    await goi('/api/muse-api/tao', { loiNhac: ['canh mot'], maGui: 'm1' });
    await goi('/api/muse-api/tao', { loiNhac: ['canh mot'], maGui: 'm1' });
    tt = await cho(async () => { const x = (await goi('/api/muse-api/trang-thai')).du; return x.dem.hoanTat === 1 && x; }, 'video về');
    assert.strictEqual(post.length, 1, 'gửi lại cùng lượt không trả thêm');
    assert(post[0].model === 'muse-2' && post[0].duration_seconds === 10);
    const v = await fetch(`${goc}/api/media?id=${tt.viec[0].media}`, { headers: { Range: 'bytes=4-7' } });
    assert(v.status === 206 && (await v.text()) === 'ftyp', 'xem được video, tua được');
    // đổi thư mục video: vẫn xem được video cũ
    assert.strictEqual((await goi('/api/cai-dat', { thuMucVideo: path.join(nha, 'kho moi') })).ma, 200);
    assert.strictEqual((await goi(`/api/media?id=${tt.viec[0].media}`)).ma, 200, 'xem video cũ sau khi đổi thư mục');
    // tệp cài đặt hỏng: báo lỗi, không lùi về máy chủ khác
    const tepCd = path.join(app, 'data', 'cai-dat.json'), cdTot = fs.readFileSync(tepCd);
    fs.writeFileSync(tepCd, '{hong');
    assert(/cai-dat\.json/.test((await goi('/api/muse-api/trang-thai')).chu), 'báo tệp cài đặt hỏng');
    assert.strictEqual((await goi('/api/cai-dat', { mayChu: '' })).ma, 400, 'cài đặt hỏng: phải nhập lại địa chỉ');
    assert.strictEqual(fs.readFileSync(tepCd, 'utf8'), '{hong', 'chưa nhập đủ thì giữ nguyên tệp hỏng');
    assert.strictEqual((await goi('/api/cai-dat', { mayChu: JSON.parse(cdTot).mayChu })).ma, 200, 'sửa được từ giao diện');
    const banHong = fs.readdirSync(path.join(app, 'data')).filter((f) => f.startsWith('cai-dat-hong-'));
    assert(banHong.length === 1 && fs.readFileSync(path.join(app, 'data', banHong[0]), 'utf8') === '{hong', 'tệp hỏng được giữ lại');
    // key không lộ ra giao diện, nhật ký hay tệp
    const tatCa = [JSON.stringify(tt), nhatKy, ...fs.readdirSync(path.join(app, 'data')).filter((f) => f.endsWith('.json')).map((f) => fs.readFileSync(path.join(app, 'data', f), 'utf8'))].join('\n');
    assert(!tatCa.includes(KEY), 'key thô bị lộ');
    // F5
    assert.strictEqual((await goi('/api/nap_lai_ma', {})).du.mode, 'page', 'mã không đổi thì chỉ tải lại trang');
    fs.appendFileSync(path.join(app, 'server.js'), '\nconst x = ;\n');
    assert.strictEqual((await goi('/api/nap_lai_ma', {})).du.giuBanCu, true, 'mã lỗi thì giữ bản cũ');
    // mở lần hai khi app đang chạy (giá trị khác 1 thì không mở trình duyệt)
    const moThem = (them, xong) => new Promise((ok) => {
      const q = spawn(process.execPath, [path.join(GOC, 'server.js')], { windowsHide: true, env: { ...process.env, MUSEE_PORT: cong, MUSEE_DATA_DIR: path.join(app, 'data'), MUSEE_LIB_DIR: '', MUSEE_MO_TRANG: 'thu', ...them } });
      const hen = setTimeout(() => q.kill(), 25000);
      let chu = ''; q.stdout.on('data', (d) => { chu += d; if (xong) xong(chu); }); q.stderr.on('data', (d) => { chu += d; }); q.on('close', (ma) => { clearTimeout(hen); ok({ ma, chu }); });
    });
    // cùng dữ liệu, cùng cổng hay khác cổng đều không được chạy thêm app thứ hai
    const cungKho = await Promise.all([moThem({}), moThem({ MUSEE_PORT: await congTrong() })]);
    for (const h of cungKho) assert(h.ma === 0 && /đang chạy sẵn/.test(h.chu), 'mở lần hai cùng dữ liệu');
    // cùng thư mục nhưng đi qua lối tắt (junction)
    fs.symlinkSync(path.join(app, 'data'), path.join(nha, 'loi-tat'), 'junction');
    const quaLoiTat = await moThem({ MUSEE_DATA_DIR: path.join(nha, 'loi-tat'), MUSEE_PORT: await congTrong() });
    assert(quaLoiTat.ma === 0 && /đang chạy sẵn/.test(quaLoiTat.chu), 'lối tắt vẫn nhận ra cùng dữ liệu');
    fs.rmdirSync(path.join(nha, 'loi-tat'));
    // bản 1.0.0 (không có khoá) đang chạy: dừng và bảo tắt, không chạy song song
    const ban1 = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify({ ok: true, app: 'musee-tool', phienBan: '1.0.0', pid: 1 })); });
    await new Promise((ok) => ban1.listen(0, '127.0.0.1', ok));
    const gapBan1 = await moThem({ MUSEE_DATA_DIR: path.join(nha, 'd3'), MUSEE_PORT: ban1.address().port });
    ban1.closeAllConnections(); ban1.close();
    assert(gapBan1.ma === 1 && /Hãy tắt bản cũ/.test(gapBan1.chu), 'gặp bản 1.0.0 thì dừng');
    // khác dữ liệu: chạy riêng ở cổng kế, không tắt app đang chạy
    let daTat = false;
    const khacKho = await moThem({ MUSEE_DATA_DIR: path.join(nha, 'd2') }, (chu) => {
      const m = /127\.0\.0\.1:(\d+)/.exec(chu);
      if (m && !daTat) { daTat = true; fetch(`http://127.0.0.1:${m[1]}/api/tat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {}); }
    });
    assert(khacKho.ma === 0 && daTat && !khacKho.chu.includes(`127.0.0.1:${cong}\n`), 'khác dữ liệu thì chạy cổng khác');
    assert.strictEqual((await goi('/api/status')).ma, 200, 'app đang chạy không bị tắt');
    // liên kết mua key: https, mở ngoài app
    const mua = (await goi('/api/status')).du.muaKey;
    assert(/^https:\/\//.test(mua.url) && mua.nhan, 'liên kết mua key');
    // mở bản khác khi bản này đang chạy: bản này tự tắt, bản mới thay chỗ, dữ liệu còn nguyên
    const app2 = path.join(nha, 'app2');
    for (const f of ['server.js', 'muse_api.js', 'public', 'cong-thuc', 'lien-ket.json']) fs.cpSync(path.join(GOC, f), path.join(app2, f), { recursive: true });
    fs.writeFileSync(path.join(app2, 'package.json'), JSON.stringify({ version: '99.0.0' }));
    const thoat = new Promise((ok) => p.once('exit', ok));
    p2 = spawn(process.execPath, [path.join(app2, 'server.js')], { cwd: app2, windowsHide: true, stdio: 'ignore', env: { ...process.env, MUSEE_PORT: cong, MUSEE_DATA_DIR: path.join(app, 'data'), MUSEE_LIB_DIR: '', MUSEE_MO_TRANG: 'thu' } });
    assert.strictEqual(await thoat, 0, 'bản cũ tự tắt');
    await cho(async () => (await goi('/api/status')).du.phienBan === '99.0.0', 'bản mới thay chỗ');
    assert.strictEqual((await goi('/api/muse-api/trang-thai')).du.dem.hoanTat, 1, 'lịch sử còn nguyên');
    // nút tắt
    const thoat2 = new Promise((ok) => p2.once('exit', ok));
    assert.strictEqual((await goi('/api/tat', {})).ma, 200);
    assert.strictEqual(await thoat2, 0, 'tắt app');
    console.log('chặn trang lạ, ngách riêng, tạo video, giấu key, đổi thư mục, tệp hỏng, F5 khi mã không đổi hoặc mã lỗi, mở lần hai, thay bản mới, tắt app đều đúng');
  } finally {
    p.kill(); if (p2) p2.kill();
    kv.closeAllConnections(); kv.close();
    await nghi(500);
    fs.rmSync(nha, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
})().catch((e) => { console.log(`HỎNG ${e.stack}`); process.exitCode = 1; });
