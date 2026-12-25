'use strict';
// Ca mất tiền, mất dữ liệu ở mức mô-đun. KVAPI giả, mã hoá giả, chu kỳ ngắn.
const fs = require('fs'), path = require('path'), http = require('http');
const { taoMuseApi } = require('../muse_api');
const NHA = path.join(require('os').tmpdir(), `musee-ca-${process.pid}`);
const nghi = (ms) => new Promise((r) => setTimeout(r, ms));
const maHoa = { khoa: async (s) => Buffer.from(s).reverse().toString('base64'), mo: async (s) => Buffer.from(s, 'base64').reverse().toString('utf8') };
const KA = 'sk-gia-AAAAAAAA-1111', KB = 'sk-gia-BBBBBBBB-2222', KC = 'sk-gia-CCCCCCCC-3333';
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 32]), Buffer.from('ftypisom'), Buffer.alloc(3000, 7)]);
let kv;
const may = http.createServer(async (q, r) => {
  let than = ''; for await (const c of q) than += c;
  const tra = (ma, d) => { r.writeHead(ma, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(d)); };
  const khoa = String(q.headers.authorization || '').replace('Bearer ', '');
  const u = new URL(q.url, 'http://x');
  if (u.pathname.startsWith('/clip/')) { r.writeHead(200); return r.end(MP4); }
  if (q.method === 'POST') {
    const b = JSON.parse(than); kv.post.push({ khoa, p: b.prompt });
    const cach = kv.xuLy ? await kv.xuLy(khoa, b, kv.post.length) : 'nhan';
    const nhan = () => { const j = { id: `job-${kv.jobs.length + 1}`, khoa, prompt: b.prompt, status: kv.tt || 'queued', created_at: new Date().toISOString() }; kv.jobs.push(j); return j; };
    if (cach === 'nhan') return tra(202, { id: nhan().id, status: 'queued' });
    if (cach === 'nhan_roi_dut') { nhan(); return q.socket.destroy(); }
    if (cach === 'nhan_cham') { const j = nhan(); await nghi(500); return tra(202, { id: j.id, status: 'queued' }); }
    if (cach === 'dut') return q.socket.destroy();
    return tra(cach.ma, { error: cach.loi || 'x' });
  }
  if (u.pathname === '/v1/videos') { if (kv.treDs) await nghi(kv.treDs); return tra(200, { data: kv.jobs.filter((j) => j.khoa === khoa).slice().reverse() }); }
  const m = /^\/v1\/videos\/(.+)$/.exec(u.pathname);
  if (m) { kv.xem.push({ khoa, id: m[1] }); const j = kv.jobs.find((x) => x.id === m[1] && x.khoa === khoa); return j ? tra(200, { ...j, url: `/clip/${j.id}` }) : tra(404, { error: 'not found' }); }
  return tra(200, { status: 'active', remaining_videos: 100 });
});
let so = 0;
function moi(them) {
  const dir = path.join(NHA, String(++so)); fs.mkdirSync(dir, { recursive: true });
  kv = { post: [], jobs: [], xem: [] };
  const mk = () => taoMuseApi({ dataDir: dir, thuVien: () => path.join(dir, 'lib'), mayChu: () => `http://127.0.0.1:${may.address().port}`, maHoa, nhipMs: 1, choDoiChieuMs: 300, ...them });
  return { m: mk(), mk, dir, viec: path.join(dir, 'muse-api-viec.json'), key: path.join(dir, 'muse-api-keys.json') };
}
const vong = async (m, n = 10) => { for (let i = 0; i < n; i++) { await m.vong(); await nghi(8); } };
// chờ tới đúng tình huống cần thử; không tới được thì bài kiểm hỏng, không được xanh rỗng
const toi = async (dk, ten) => { for (let i = 0; i < 400; i++) { if (await dk()) return; await nghi(5); } throw new Error(`chưa tới tình huống: ${ten}`); };
const khongRo = (m) => async () => (await m.trangThai()).viec[0].trangThai === 'khong_ro';
const loi = (p) => Promise.resolve().then(p).then(() => '', (e) => e.message);
let hong = 0;
const kq = (ten, dk, them) => { if (!dk) hong++; console.log(`${dk ? 'DAT ' : 'HONG'} ${ten} | ${JSON.stringify(them)}`); };
const err0 = console.error; const nhatKy = []; console.error = (...a) => nhatKy.push(a.join(' '));

const ca = {
  async 'T1 đứt mạng sau khi KVAPI đã nhận: tự đối chiếu, một lần gửi'() {
    const { m } = moi(); await m.luuKey({ ten: 'A', khoa: KA }); kv.xuLy = () => 'nhan_roi_dut';
    await m.tao({ loiNhac: 'x', maGui: '1' }); await vong(m, 15); const t = await m.trangThai();
    return [kv.post.length === 1 && t.viec[0].maJob === 'job-1', { gui: kv.post.length, tt: t.viec[0].trangThai }];
  },
  async 'T2 đứt mạng, người dùng Bỏ theo dõi rồi Tạo lại: phải đối chiếu trước, không gửi lần hai'() {
    const { m } = moi({ choDoiChieuMs: 60000 }); await m.luuKey({ ten: 'A', khoa: KA }); kv.xuLy = (k, b, n) => (n === 1 ? 'nhan_roi_dut' : 'nhan');
    const p = m.tao({ loiNhac: 'x', maGui: '1' }); await p; await toi(khongRo(m), 'đã gửi rồi đứt'); if (kv.post.length !== 1) throw new Error('phải đã gửi đúng 1 lần');
    const id = (await m.trangThai()).viec[0].id; m.boTheoDoi(id); const r = await m.taoLai(id); await vong(m, 5);
    return [kv.jobs.length === 1, { guiKvapi: kv.post.length, jobTruTien: kv.jobs.length, traVe: r }];
  },
  async 'T3 Tạo lại gọi hai lần cho cùng một việc Lỗi: một lần gửi mới'() {
    const { m } = moi(); await m.luuKey({ ten: 'A', khoa: KA }); kv.xuLy = (k, b, n) => (n === 1 ? { ma: 400, loi: 'tu choi' } : 'nhan');
    await m.tao({ loiNhac: 'x', maGui: '1' }); await vong(m, 5); const id = (await m.trangThai()).viec[0].id;
    await Promise.all([m.taoLai(id), m.taoLai(id)]); await vong(m, 5);
    return [kv.jobs.length === 1, { jobTruTien: kv.jobs.length }];
  },
  async 'T4 sổ không ghi được lúc Tạo: báo lỗi thì không được gửi'() {
    const o = moi(); const { m } = o; await m.luuKey({ ten: 'A', khoa: KA }); await m.tao({ loiNhac: 'mồi', maGui: '0' }); await vong(m, 5);
    fs.chmodSync(o.viec, 0o444); const l = await loi(() => m.tao({ loiNhac: 'x', maGui: '1' })); fs.chmodSync(o.viec, 0o666); await vong(m, 8);
    const n = kv.post.filter((p) => p.p === 'x').length;
    return [!(l && n), { loiTraVe: l.slice(0, 60), vanGui: n }];
  },
  async 'T5 sổ không ghi được đúng lúc gửi: việc phải gửi lại được, F5 không bị chặn mãi'() {
    const o = moi(); const { m } = o; await m.luuKey({ ten: 'A', khoa: KA }); kv.xuLy = (k, b, n) => (n === 1 ? { ma: 429 } : 'nhan');
    await m.tao({ loiNhac: 'x', maGui: '1' }); await nghi(60);
    fs.chmodSync(o.viec, 0o444); await m.vong(); fs.chmodSync(o.viec, 0o666); await vong(m, 20);
    const t = (await m.trangThai()).viec[0];
    return [t.trangThai !== 'dang_gui' && !m.dangBan(), { tt: t.trangThai, dangBan: m.dangBan(), gui: kv.post.length, boTheoDoi: await loi(() => m.boTheoDoi(t.id)) }];
  },
  async 'T6 tự chuyển key không đè lựa chọn người dùng vừa bấm'() {
    const { m } = moi(); await m.luuKey({ ten: 'A', khoa: KA }); await m.luuKey({ ten: 'B', khoa: KB }); const c = (await m.luuKey({ ten: 'C', khoa: KC })).id;
    kv.xuLy = (k) => (k === KA ? { ma: 402 } : 'nhan_cham');
    await m.tao({ loiNhac: 'x', maGui: '1' }); await toi(() => kv.post.length === 2, 'đang gửi bằng key B');
    m.chonKey(c); await nghi(700); const t = await m.trangThai();
    return [t.keys.find((k) => k.chon).ten === 'C', { daChon: 'C', dangChon: t.keys.find((k) => k.chon).ten }];
  },
  async 'T7 hai việc cùng lời nhắc, việc đầu đứt mà KVAPI chưa nhận: không nhận nhầm job của việc hai'() {
    const { m } = moi({ choDoiChieuMs: 2000 }); await m.luuKey({ ten: 'A', khoa: KA }); kv.treDs = 150; kv.xuLy = (k, b, n) => (n === 1 ? 'dut' : 'nhan_cham');
    await m.tao({ loiNhac: 'x', maGui: '1' }); await toi(khongRo(m), 'việc đầu bị đứt');
    const h = m.vong(); await nghi(40); await m.tao({ loiNhac: 'x', maGui: '2' }); await h; await nghi(700);
    const t = await m.trangThai(); const ma = t.viec.map((v) => v.maJob);
    return [new Set(ma.filter(Boolean)).size === ma.filter(Boolean).length, { maJob: ma, jobThat: kv.jobs.length }];
  },
  async 'T8 Tạo trong lúc app đang nạp mã (đã dung): không được trả ok rồi mất việc'() {
    const o = moi(); await o.m.luuKey({ ten: 'A', khoa: KA }); o.m.dung();
    let r; const l = await loi(async () => { r = await o.m.tao({ loiNhac: 'x', maGui: '1' }); });
    const m2 = o.mk(); const t = await m2.trangThai();
    return [Boolean(l) || t.viec.length === 1, { traVe: r, loi: l, tienTrinhMoiThay: t.viec.length }];
  },
  async 'T9 sổ hỏng: không ghi đè, báo lỗi'() {
    const o = moi(); await o.m.luuKey({ ten: 'A', khoa: KA }); await o.m.tao({ loiNhac: 'x', maGui: '1' }); await vong(o.m, 3); o.m.dung();
    fs.writeFileSync(o.viec, '\0\0\0'); const m2 = o.mk(); const t = await m2.trangThai(); const l = await loi(() => m2.tao({ loiNhac: 'y', maGui: '2' }));
    return [Boolean(t.loiSo) && Boolean(l) && fs.readFileSync(o.viec, 'utf8') === '\0\0\0', { loiSo: Boolean(t.loiSo), tao: l.slice(0, 40) }];
  },
  async 'T10 sửa key giữa chừng: việc cũ hỏi bằng key cũ, việc mới bằng key mới, clip về'() {
    const { m, dir } = moi(); const a = (await m.luuKey({ ten: 'A', khoa: KA })).id; await m.tao({ loiNhac: 'x', maGui: '1' }); await vong(m, 3);
    await m.luuKey({ id: a, ten: 'A', khoa: KB }); await m.tao({ loiNhac: 'y', maGui: '2' }); kv.xem.length = 0; await vong(m, 5); kv.jobs.forEach((j) => { j.status = 'done'; }); await vong(m, 10);
    const t = await m.trangThai();
    return [t.dem.hoanTat === 2 && kv.post[1].khoa === KB && kv.xem.filter((x) => x.id === 'job-1').every((x) => x.khoa === KA) && fs.readdirSync(path.join(dir, 'lib/muse-api/clip')).length === 2 && t.keys.length === 1, t.dem];
  },
  async 'T11 KVAPI dội key trong câu lỗi: phải che'() {
    const { m, viec } = moi(); await m.luuKey({ ten: 'A', khoa: KA }); kv.xuLy = (k) => ({ ma: 400, loi: `bad token ${k} Bearer ${k}` });
    await m.tao({ loiNhac: 'x', maGui: '1' }); await vong(m, 3); const s = JSON.stringify(await m.trangThai()) + fs.readFileSync(viec, 'utf8');
    return [!s.includes(KA), (await m.trangThai()).viec[0].loi];
  },
  async 'T12 hai việc cùng lời nhắc đều được nhận rồi đứt: nối đúng hai job, không gửi thêm'() {
    const { m } = moi(); await m.luuKey({ ten: 'A', khoa: KA }); kv.xuLy = () => 'nhan_roi_dut';
    await m.tao({ loiNhac: 'x\nx', maGui: '1' }); await vong(m, 20); const t = await m.trangThai();
    return [kv.post.length === 2 && new Set(t.viec.map((v) => v.maJob)).size === 2, t.viec.map((v) => v.maJob)];
  },
  async 'T13 tắt đột ngột lúc đang gửi (sổ ghi dang_gui): mở lại đối chiếu, không gửi lần hai'() {
    const o = moi(); await o.m.luuKey({ ten: 'A', khoa: KA }); kv.xuLy = () => 'nhan_cham';
    await o.m.tao({ loiNhac: 'x', maGui: '1' }); await toi(() => kv.jobs.length === 1, 'KVAPI đã nhận, app chưa được trả lời'); if (JSON.parse(fs.readFileSync(o.viec, 'utf8')).viec[0].trangThai !== 'dang_gui') throw new Error('sổ phải đang ghi dang_gui');
    o.m.dung(); const m2 = o.mk(); await m2.trangThai(); await vong(m2, 10); await nghi(600); const t = await m2.trangThai();
    return [kv.post.length === 1 && t.viec[0].maJob === 'job-1', { gui: kv.post.length, maJob: t.viec[0].maJob }];
  },
  async 'T14 xoá key đang có việc chạy: việc vẫn về clip'() {
    const { m } = moi(); const a = (await m.luuKey({ ten: 'A', khoa: KA })).id; await m.tao({ loiNhac: 'x', maGui: '1' }); await vong(m, 3); m.xoaKey(a);
    kv.jobs[0].status = 'done'; await vong(m, 5); const t = await m.trangThai(); return [t.dem.hoanTat === 1 && t.keys.length === 0, t.dem];
  },
  async 'T15 ổ không có link(): video vẫn được lưu, không để lại tệp .part'() {
    const { m, dir } = moi(); await m.luuKey({ ten: 'A', khoa: KA }); kv.tt = 'done'; const goc = fs.linkSync;
    fs.linkSync = () => { throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); };
    try { await m.tao({ loiNhac: 'x', maGui: '1' }); await vong(m, 8); } finally { fs.linkSync = goc; }
    const t = await m.trangThai(); const tep = fs.readdirSync(path.join(dir, 'lib/muse-api/clip'));
    return [t.dem.hoanTat === 1 && tep.length === 1 && tep[0].endsWith('.mp4'), { dem: t.dem, tep: tep.length }];
  },
  async 'T16 bản mã hoá cũ không mở được: dán lại cùng key là dùng được, kể cả sau khi mở lại app'() {
    const kq2 = [];
    for (const suaKey of [true, false]) {
      const o = moi(); const id = (await o.m.luuKey({ ten: 'A', khoa: KA })).id; o.m.dung();
      const so = JSON.parse(fs.readFileSync(o.key, 'utf8')); so.keys[0].ma = 'hong'; fs.writeFileSync(o.key, JSON.stringify(so));
      const m2 = o.mk(); await m2.luuKey({ id: suaKey ? id : '', ten: 'A', khoa: KA }); m2.dung();
      const m3 = o.mk(); await m3.tao({ loiNhac: 'x', maGui: '1' }); await vong(m3, 5);
      kq2.push(kv.post.length === 1 && kv.post[0].khoa === KA && (await m3.trangThai()).keys.length === 1);
    }
    return [kq2.every(Boolean), kq2];
  },
  async 'T18 thêm key xong tạo ngay: gửi liền, không đợi nhịp sau'() {
    const kq2 = [];
    for (let i = 0; i < 20; i++) { const { m } = moi(); await m.luuKey({ ten: 'A', khoa: KA }); await m.tao({ loiNhac: 'x', maGui: '1' }); await toi(() => kv.post.length === 1, 'gửi liền'); kq2.push(kv.post.length); m.dung(); }
    return [kq2.length === 20, { lan: kq2.length }];
  },
  async 'T17 cài đặt hỏng: không gửi key đi đâu, sửa xong thì tự gửi'() {
    let hongCd = true; const { m } = moi({ mayChu: () => { if (hongCd) throw new Error('cai-dat.json hỏng'); return `http://127.0.0.1:${may.address().port}`; } });
    await m.luuKey({ ten: 'A', khoa: KA }); await m.tao({ loiNhac: 'x', maGui: '1' }); await vong(m, 5); const luc1 = kv.post.length;
    hongCd = false; await vong(m, 5); const v = (await m.trangThai()).viec[0];
    return [luc1 === 0 && kv.post.length === 1 && v.maJob === 'job-1', { luc1, sau: kv.post.length }];
  },
};
may.listen(0, '127.0.0.1', async () => {
  for (const [ten, f] of Object.entries(ca)) { try { const [dk, them] = await f(); kq(ten, dk, them); } catch (e) { kq(`${ten} (script lỗi)`, false, e.stack.slice(0, 300)); } }
  const lo = nhatKy.some((x) => [KA, KB, KC].some((k) => x.includes(k)));
  kq('nhật ký không có key', !lo, nhatKy.length);
  may.closeAllConnections(); may.close();
  fs.rmSync(NHA, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  console.log(`TỔNG ca-tien: ${Object.keys(ca).length + 1} mục, ${hong} hỏng`); process.exit(hong ? 1 : 0);
});
