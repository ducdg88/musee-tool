'use strict';
// Mục "Muse API". Tạo video Muse 2, 10 giây qua KVAPI bằng key người dùng tự dán trong app.
//   data/muse-api-keys.json  danh sách key, giá trị mã hoá DPAPI (chỉ người dùng Windows này mở được)
//   data/muse-api-viec.json  sổ việc, không tự xoá
//   data/muse-api-anh/       ảnh tham chiếu đã gửi (để Tạo lại)
// Luật tiền: ghi việc xuống đĩa TRƯỚC khi gửi; gửi không rõ kết quả thì đối chiếu danh sách của key, không tự gửi lại.
// Luật ghi sổ: thao tác của Người dùng và bước ngay trước khi gửi đi qua giaoDich() (ghi hỏng thì bộ nhớ trở về như cũ);
// điều đã xảy ra ở KVAPI (mã job, xong, lỗi) thì giữ trong bộ nhớ và ghi lại tới khi được.
// Sau mỗi await phải nhìn lại trạng thái: việc, key hay cả app có thể đã đổi trong lúc chờ.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const MODEL = 'muse-2';
const GIAY = 10;
const LUOT = 2; // muse-2: 0,2 lượt mỗi giây
const XONG = new Set(['done', 'failed']);
const HONG_TU_XA = new Set(['failed', 'error', 'cancelled']);
const DUOI_ANH = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const TOI_DA_DONG = 50;
const TOI_DA_THAN = 64 * 1024 * 1024;
const TOI_DA_MA_GUI = 64;
const TRE_NHAN_MS = 15 * 60000; // KVAPI ghi giờ tạo job muộn hơn lúc app gửi tối đa chừng này
// số hạn mức của lần đo được gần nhất, giữ lại khi lần kiểm sau bị lỗi mạng
const TRUONG_HAN_MUC = ['tinhTrang', 'conLuot', 'conMuse2', 'goi', 'tongLuot', 'daDung', 'hetHan', 'coHetHan', 'kieuGoi', 'thongKe'];
const soHoacNull = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);

// ---------- DPAPI: giá trị đi qua stdin, không bao giờ nằm trên dòng lệnh ----------
function dpapi(kieu, vao) {
  const lenh = kieu === 'ma'
    ? "$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;$s=[Console]::In.ReadToEnd();$b=[Text.Encoding]::UTF8.GetBytes($s);[Console]::Out.Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect($b,$null,'CurrentUser')))"
    : "$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;$s=[Console]::In.ReadToEnd();$b=[Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($s),$null,'CurrentUser');[Console]::Out.Write([Text.Encoding]::UTF8.GetString($b))";
  return new Promise((ok, loi) => {
    const p = execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', lenh],
      { windowsHide: true, encoding: 'utf8', timeout: 30000 },
      (e, ra) => (e || !ra ? loi(new Error(kieu === 'ma' ? 'Không mã hoá được key (DPAPI)' : 'Không mở được key đã mã hoá, hãy dán lại key')) : ok(ra.trim())));
    p.stdin.on('error', () => {});
    p.stdin.end(vao);
  });
}

// ---------- tiện ích ----------
const laChe = (s) => /[•*…]/.test(String(s || ''));
const hopLeKhoa = (s) => /^[\x21-\x7e]{8,512}$/.test(s) && !laChe(s);
const cheKhoa = (s) => (s ? `••••${String(s).slice(-4)}` : '');
const bamKhoa = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 20);
const maMoi = (dau) => `${dau}_${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
const loiHttp = (ma, chu) => Object.assign(new Error(chu), { http: ma });

function ghiTep(tep, du) {
  fs.mkdirSync(path.dirname(tep), { recursive: true });
  const tam = `${tep}.${process.pid}.tmp`;
  fs.writeFileSync(tam, JSON.stringify(du, null, 1), 'utf8');
  // Windows: tệp đích đang bị phần mềm khác mở thì rename báo EPERM/EBUSY trong chốc lát
  for (let lan = 0; ; lan++) {
    try { fs.renameSync(tam, tep); return; } catch (e) {
      if (lan >= 20 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
}

// Thiếu tệp thì là sổ mới; tệp có mà đọc hỏng thì ném lỗi, tuyệt đối không ghi đè bằng sổ rỗng.
function docSo(tep, moi, truong) {
  let tho;
  try { tho = fs.readFileSync(tep, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return moi; throw e; }
  const du = JSON.parse(tho.replace(/^\uFEFF/, ''));
  if (!du || !Array.isArray(du[truong])) throw new Error('sai cấu trúc');
  return du;
}

function taoMuseApi(tuyChon) {
  const {
    dataDir,
    thuVien,                     // () => thư mục lưu video
    mayChu,                      // () => địa chỉ máy chủ API; ném lỗi khi tệp cài đặt hỏng
    nhipMs = 5000,
    choDoiChieuMs = 180000,      // gửi đứt mà sau chừng này danh sách vẫn không có thì báo Lỗi cho Người dùng quyết
    hanChoGuiMs = 6 * 3600000,   // việc chưa gửi để quá lâu thì không tự gửi nữa
    hanPostMs = 60000,
    gianKiemMs = 30000,          // hai lượt kiểm hạn mức tự động của một key cách nhau tối thiểu
    chuKyChonMs = 5 * 60000,     // key đang chọn, chỉ khi giao diện đang mở mục này
    chuKyKhacMs = 30 * 60000,    // các key khác
    moGanDayMs = 30000,          // quá lâu không có lượt xem thì coi như vừa mở lại mục
    maHoa = { khoa: (s) => dpapi('ma', s), mo: (s) => dpapi('mo', s) },
  } = tuyChon;
  const tepKey = path.join(dataDir, 'muse-api-keys.json');
  const tepViec = path.join(dataDir, 'muse-api-viec.json');
  const thuMucAnh = path.join(dataDir, 'muse-api-anh');

  let soKey = null;
  let soViec = null;
  let loiSo = '';
  let dung = false;
  let henGio = null;
  let lech = 0;                  // giờ máy chủ trừ giờ máy này
  let theHe = 0;                 // tăng mỗi lần dừng: lượt còn dở của đời trước phải thôi
  let dangPost = 0;              // số lượt gửi thật đang chờ KVAPI trả lời
  let dangTai = 0;
  let canGhiKey = false, canGhiViec = false; // có điều đã xảy ra mà chưa ghi được xuống đĩa
  const dangTaoLai = new Map();  // id việc gốc -> lượt Tạo lại đang chạy
  let dangGui = null;
  let dangHoi = null;
  const roKhoa = new Map();      // id key -> key thô, chỉ trong bộ nhớ
  const henHoi = new Map();      // id việc -> lúc được hỏi tiếp
  const dangKiem = new Map();    // id key -> lượt kiểm đang chạy
  const lanKiem = new Map();     // id key -> lúc bắt đầu lượt kiểm gần nhất
  const henKiem = new Map();     // id key -> hẹn giờ kiểm sau khi gửi việc, việc xong hay lỗi
  let lanXem = 0;                // lượt giao diện đọc trang-thai gần nhất

  function nap() {
    try {
      soKey = docSo(tepKey, { chon: null, keys: [] }, 'keys');
      soViec = docSo(tepViec, { viec: [] }, 'viec');
      loiSo = '';
      canGhiKey = false; canGhiViec = false;
      // tắt giữa lúc đang gửi: không biết máy chủ đã nhận chưa
      let doi = false;
      for (const v of soViec.viec) {
        if (v.trangThai === 'dang_gui') { v.trangThai = 'khong_ro'; v.ghiChu = 'App tắt đúng lúc đang gửi, đang đối chiếu với KVAPI'; doi = true; }
      }
      if (doi) luuViec();
    } catch (e) {
      soKey = null; soViec = null;
      loiSo = `Sổ Muse API trong ${dataDir} đọc không được (${e.code || e.message}). App không ghi đè, hãy kiểm tệp muse-api-keys.json và muse-api-viec.json.`;
    }
  }
  function sanSang() {
    if (!soKey || !soViec) nap();
    if (loiSo) throw loiHttp(500, loiSo);
  }
  // Ghi điều đã xảy ra: không ném lỗi, chưa ghi được thì nhịp sau ghi lại.
  function luuKey() {
    if (dung) return;
    try { ghiTep(tepKey, soKey); canGhiKey = false; } catch (e) { canGhiKey = true; console.error(`Muse API chưa ghi được sổ key (${e.code || e.message}), sẽ ghi lại`); }
  }
  function luuViec() {
    if (dung) return;
    try { ghiTep(tepViec, soViec); canGhiViec = false; } catch (e) { canGhiViec = true; console.error(`Muse API chưa ghi được sổ việc (${e.code || e.message}), sẽ ghi lại`); }
  }
  function ghiBu() {
    if (canGhiKey && soKey) luuKey();
    if (canGhiViec && soViec) luuViec();
  }
  const choGhi = (chuaLam) => { if (dung) throw loiHttp(503, `App đang nạp bản mới, ${chuaLam}. Đợi vài giây rồi thử lại.`); };
  // Đổi bộ nhớ và ghi đĩa là một bước (sua() không được có await). Ghi hỏng thì bộ nhớ trở về như cũ rồi báo lỗi.
  function giaoDich(so, truong, chuaLam, sua) {
    choGhi(chuaLam);
    const mang = so[truong];
    const cu = mang.map((x) => [x, { ...x }]);
    const dau = { ...so };
    const tra = (x, goc) => { for (const t of Object.keys(x)) delete x[t]; Object.assign(x, goc); };
    try {
      const kq = sua();
      ghiTep(truong === 'keys' ? tepKey : tepViec, so);
      if (truong === 'keys') canGhiKey = false; else canGhiViec = false;
      return kq;
    } catch (e) {
      mang.length = cu.length;
      for (const [x, goc] of cu) tra(x, goc);
      tra(so, dau);
      throw e.http ? e : loiHttp(500, `Không ghi được sổ Muse API (${e.code || e.message}), ${chuaLam}. Thử lại sau.`);
    }
  }
  const suaKey = (chuaLam, sua) => giaoDich(soKey, 'keys', chuaLam, sua);
  const suaViec = (chuaLam, sua) => giaoDich(soViec, 'viec', chuaLam, sua);

  // Không có địa chỉ dự phòng: cài đặt hỏng thì dừng, để key không bị gửi nhầm sang máy chủ khác.
  const may = () => {
    const dc = mayChu();
    try { return new URL(dc).origin; } catch { throw loiHttp(500, 'Địa chỉ máy chủ API trong Cài đặt không hợp lệ'); }
  };
  const timKey = (id) => soKey.keys.find((k) => k.id === id);
  const timViec = (id) => soViec.viec.find((v) => v.id === id);
  const keyHien = () => soKey.keys.filter((k) => !k.an && !k.xoaCho);
  const viecCanKey = (id) => soViec.viec.filter((v) => v.maKey === id && !XONG.has(v.trangThai) && v.trangThai !== 'cho_gui');

  function sach(chu) {
    let s = String(chu || '');
    for (const k of roKhoa.values()) s = s.split(k).join(cheKhoa(k));
    return s.replace(/Bearer\s+[^\s"']+/gi, 'Bearer ••••').slice(0, 300);
  }

  async function khoaTho(id) {
    if (roKhoa.has(id)) return roKhoa.get(id);
    const k = timKey(id);
    if (!k) throw new Error('Key của việc này không còn trong danh sách');
    const s = await maHoa.mo(k.ma);
    roKhoa.set(id, s);
    return s;
  }

  async function goi(khoa, duong, than, hanMs) {
    const res = await fetch(may() + duong, {
      method: than ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${khoa}`, ...(than ? { 'Content-Type': 'application/json' } : {}) },
      body: than ? JSON.stringify(than) : undefined,
      signal: AbortSignal.timeout(hanMs || 30000),
    });
    const gio = Date.parse(res.headers.get('date') || '');
    if (gio) lech = gio - Date.now();
    const chu = await res.text();
    let du = null;
    try { du = JSON.parse(chu); } catch { /* không phải JSON */ }
    return { ma: res.status, du, loi: sach((du && du.error) || (res.ok ? '' : chu)) };
  }

  // ---------- key ----------
  // Mã hoá mất vài trăm mili giây nên làm TRƯỚC; mọi bước tra và đổi danh sách nằm trong themKey, không có await.
  function themKey(tho, ten, ma) {
    const bam = bamKhoa(tho);
    let k = soKey.keys.find((x) => x.bam === bam);
    if (!k) {
      k = { id: maMoi('k'), ten: ten || `Key ${keyHien().length + 1}`, bam, duoi: tho.slice(-4), tao: new Date().toISOString() };
      soKey.keys.push(k);
    }
    k.ma = ma; // dán lại cùng key thì thay bản mã hoá cũ: bản cũ có thể không mở được nữa (đổi máy, cài lại Windows)
    delete k.an; delete k.xoaCho;
    if (ten) k.ten = ten;
    roKhoa.set(k.id, tho);
    return k;
  }

  async function luuKeyMoi({ id, ten, khoa }) {
    sanSang();
    choGhi('chưa lưu key');
    ten = String(ten || '').trim().slice(0, 60);
    khoa = String(khoa || '').trim();
    const coKhoaMoi = khoa && !laChe(khoa);
    if (coKhoaMoi && !hopLeKhoa(khoa)) throw loiHttp(400, 'Key không hợp lệ: phải liền một chuỗi, ít nhất 8 ký tự, không có khoảng trắng hay dấu tiếng Việt');
    if (!id && !coKhoaMoi) throw loiHttp(400, 'Hãy dán API Key');
    const ma = coKhoaMoi ? await maHoa.khoa(khoa) : null;
    const kq = suaKey('chưa lưu key', () => {
      if (!id) {
        const k = themKey(khoa, ten, ma);
        if (!soKey.chon || !keyHien().some((x) => x.id === soKey.chon)) soKey.chon = k.id;
        return { id: k.id };
      }
      const cu = timKey(id); // tra lại sau khi chờ mã hoá: có thể vừa bị xoá hay sửa
      if (!cu || cu.an) throw loiHttp(404, 'Không tìm thấy key');
      if (!coKhoaMoi || bamKhoa(khoa) === cu.bam) {
        if (ten) cu.ten = ten;
        if (coKhoaMoi) { cu.ma = ma; roKhoa.set(cu.id, khoa); }
        return { id: cu.id };
      }
      // Đổi giá trị: bản ghi cũ ẩn đi nhưng giữ tới khi việc của nó xong (KVAPI chỉ cho key đã tạo xem việc).
      const moi = themKey(khoa, ten || cu.ten, ma);
      cu.an = true;
      if (soKey.chon === cu.id) soKey.chon = moi.id;
      donKey();
      return { id: moi.id, giuKeyCu: viecCanKey(cu.id).length };
    });
    kiemNen(kq.id);
    guiCho();
    return kq;
  }

  function donKey() {
    const truoc = soKey.keys.length;
    soKey.keys = soKey.keys.filter((k) => !((k.an || k.xoaCho) && !viecCanKey(k.id).length));
    for (const id of roKhoa.keys()) if (!timKey(id)) roKhoa.delete(id);
    return soKey.keys.length !== truoc;
  }

  function chonKey(id) {
    sanSang();
    suaKey('chưa đổi key', () => {
      if (!keyHien().some((k) => k.id === id)) throw loiHttp(404, 'Không tìm thấy key');
      soKey.chon = id;
    });
    kiemNen(id);
    guiCho();
  }

  // Chỉ chạy khi Người dùng bấm Xoá.
  function xoaKey(id) {
    sanSang();
    const chonCu = soKey.chon;
    const con = viecCanKey(id).length;
    suaKey('chưa xoá key', () => {
      const k = timKey(id);
      if (!k || k.an) throw loiHttp(404, 'Không tìm thấy key');
      k.xoaCho = true;
      if (soKey.chon === id) soKey.chon = (keyHien()[0] || {}).id || null;
      donKey();
    });
    if (soKey.chon && soKey.chon !== chonCu) kiemNen(soKey.chon);
    return { giuLai: con };
  }

  // Cùng một key không có hai lượt kiểm chồng nhau: lượt gọi sau dùng chung kết quả.
  function kiemKey(id) {
    let p = dangKiem.get(id);
    if (!p) {
      lanKiem.set(id, Date.now());
      p = doKiem(id).finally(() => dangKiem.delete(id));
      dangKiem.set(id, p);
    }
    return p;
  }

  // Chỉ GET /v1/key và /v1/balance, không tốn lượt.
  async function doKiem(id) {
    sanSang();
    const k = timKey(id);
    if (!k) throw loiHttp(404, 'Không tìm thấy key');
    const trang = { luc: new Date().toISOString() };
    try {
      const khoa = await khoaTho(id);
      const thongTin = await goi(khoa, '/v1/key', null, 20000);
      if (thongTin.ma === 401) Object.assign(trang, { tot: false, tuChoi: true, loi: 'Key sai hoặc đã bị khoá (401)' });
      else if (thongTin.ma !== 200 || !thongTin.du) Object.assign(trang, { tot: null, loi: `KVAPI trả ${thongTin.ma}, chưa kiểm được` });
      else {
        const du = await goi(khoa, '/v1/balance', null, 20000).catch(() => null);
        const sd = (du && du.ma === 200 && du.du) || {};
        const tk = thongTin.du.totals && typeof thongTin.du.totals === 'object' ? thongTin.du.totals : null;
        const con = soHoacNull(sd.remaining_videos ?? thongTin.du.remaining_videos);
        const tong = soHoacNull(thongTin.du.total_videos ?? (tk && tk.total_videos));
        // hetHan null có hai nghĩa: KVAPI trả null (không giới hạn ngày) hoặc không trả trường này (không rõ)
        const nguonHan = [sd, thongTin.du].find((x) => x.expires_at !== undefined);
        const kieu = sd.plan_type ?? thongTin.du.plan_type;
        Object.assign(trang, {
          soLuc: trang.luc,
          tot: !thongTin.du.status || thongTin.du.status === 'active',
          tinhTrang: String(thongTin.du.status || ''),
          conLuot: con,
          conMuse2: soHoacNull(sd.remaining_videos_muse2),
          goi: String(thongTin.du.tier_name || sd.tier_name || ''),
          tongLuot: tong,
          daDung: con != null && tong != null && tong >= con ? tong - con : null,
          hetHan: nguonHan && nguonHan.expires_at != null ? String(nguonHan.expires_at) : null,
          coHetHan: Boolean(nguonHan),
          kieuGoi: kieu == null ? null : String(kieu),
          thongKe: tk ? { jobs: soHoacNull(tk.jobs), done: soHoacNull(tk.done), failed: soHoacNull(tk.failed), pending: soHoacNull(tk.pending) } : null,
        });
      }
    } catch (e) { Object.assign(trang, { tot: null, loi: sach(`Không nối được KVAPI: ${e.message}`) }); }
    // app đang dừng để nạp mã thì thôi ghi; key có thể đã bị xoá trong lúc chờ
    const nay = !dung && soKey && timKey(id);
    if (!nay) return trang;
    if (trang.tot === null && nay.trang) {
      const cu = nay.trang;
      for (const t of TRUONG_HAN_MUC) if (cu[t] !== undefined) trang[t] = cu[t];
      if (cu.soLuc) trang.soLuc = cu.soLuc;
      if (cu.tuChoi) trang.tuChoi = true;
    }
    nay.trang = trang;
    luuKey();
    return trang;
  }

  // ---------- tự cập nhật hạn mức, luôn chạy nền ----------
  function kiemNen(id) {
    if (dung || !soKey || !timKey(id)) return;
    kiemKey(id).catch((e) => console.error(`Muse API kiểm hạn mức lỗi: ${sach(e.message)}`));
  }

  // Sau khi gửi việc, khi việc xong hay lỗi: gộp lại, cách lượt trước ít nhất gianKiemMs. Key bị 401 thì thôi.
  function kiemSau(id) {
    const k = id && soKey && timKey(id);
    if (dung || !k || k.an || (k.trang && k.trang.tuChoi) || henKiem.has(id)) return;
    const hen = setTimeout(() => {
      henKiem.delete(id);
      const dang = dangKiem.get(id);
      // lượt đang chạy có thể đã đọc số trước sự kiện này: đợi xong rồi hẹn lại
      if (dang) dang.then(() => kiemSau(id), () => {});
      // từ lúc hẹn tới giờ đã có lượt kiểm khác (chọn key, bấm Kiểm tra): hẹn lại cho đủ khoảng cách
      else if (Date.now() - (lanKiem.get(id) || 0) < gianKiemMs) kiemSau(id);
      else kiemNen(id);
    }, Math.max(0, (lanKiem.get(id) || 0) + gianKiemMs - Date.now()));
    hen.unref();
    henKiem.set(id, hen);
  }

  // Gọi từ lượt giao diện đọc trang-thai: không mở mục này thì không hỏi định kỳ.
  function kiemDinhKy() {
    const nay = Date.now();
    const vuaMo = nay - lanXem > moGanDayMs;
    lanXem = nay;
    for (const k of soKey.keys) {
      const t = k.trang;
      if (k.an || (t && t.tuChoi)) continue;
      const lan = lanKiem.get(k.id) || (t ? Date.parse(t.luc) || 0 : 0);
      const chuKy = vuaMo ? gianKiemMs : (soKey.chon === k.id ? chuKyChonMs : chuKyKhacMs);
      if (!lan || nay - lan >= chuKy) kiemNen(k.id);
    }
  }

  // ---------- tạo việc ----------
  function luuAnh(anh) {
    if (!anh) return [];
    if (!Array.isArray(anh) || anh.length > 5) throw loiHttp(400, 'Tối đa 5 ảnh tham chiếu');
    return anh.map((a) => {
      const duoi = a && DUOI_ANH[a.mime_type];
      const du = duoi && typeof a.data_base64 === 'string' ? Buffer.from(a.data_base64, 'base64') : null;
      if (!du || !du.length) throw loiHttp(400, 'Ảnh tham chiếu chỉ nhận png, jpg, webp');
      if (du.length > 8 * 1024 * 1024) throw loiHttp(400, 'Mỗi ảnh tối đa 8 MB');
      const tep = `${crypto.createHash('sha1').update(du).digest('hex')}.${duoi}`;
      fs.mkdirSync(thuMucAnh, { recursive: true });
      const dich = path.join(thuMucAnh, tep);
      if (!fs.existsSync(dich)) { // ghi tệp tạm rồi đổi tên: đĩa đầy giữa chừng không để lại ảnh cụt mang tên thật
        fs.writeFileSync(`${dich}.tmp`, du);
        fs.renameSync(`${dich}.tmp`, dich);
      }
      return { tep, mime_type: a.mime_type, filename: String(a.filename || tep).replace(/[^A-Za-z0-9._-]/g, '_').slice(-80) };
    });
  }

  function viecMoi(loiNhac, tiLe, anh) {
    return { id: maMoi('v'), loiNhac, tiLe, model: MODEL, giay: GIAY, anh, trangThai: 'cho_gui', tao: new Date().toISOString() };
  }

  async function tao({ loiNhac, tiLe, anh, maGui }) {
    // chuẩn hoá một lần: mã so trùng và mã ghi sổ phải là một; không cắt ngắn vì hai mã khác nhau có thể trùng phần đầu
    maGui = maGui ? String(maGui) : '';
    if (maGui.length > TOI_DA_MA_GUI) throw loiHttp(400, `maGui dài quá ${TOI_DA_MA_GUI} ký tự, hãy dùng mã ngắn hơn (chưa tạo video nào)`);
    choGhi('chưa tạo video nào');
    sanSang();
    if (!keyHien().length) throw loiHttp(400, 'Chưa có API Key, hãy thêm key trước');
    // bấm đúp hay trình duyệt gửi lại cùng một lượt: không tạo thêm việc
    // từ đây tới lúc ghi sổ không được có await, để hai lượt sát nhau không cùng lọt qua
    if (maGui && soViec.viec.some((v) => v.maGui === maGui)) return { them: 0, trung: true };
    const dong = (Array.isArray(loiNhac) ? loiNhac : String(loiNhac || '').split(/\r?\n/)).map((s) => String(s).trim()).filter(Boolean);
    if (!dong.length) throw loiHttp(400, 'Hãy gõ lời nhắc');
    if (dong.length > TOI_DA_DONG) throw loiHttp(400, `Mỗi lần tối đa ${TOI_DA_DONG} dòng`);
    if (dong.some((s) => s.length > 32000)) throw loiHttp(400, 'Lời nhắc dài quá 32000 ký tự');
    tiLe = tiLe || '16:9';
    if (tiLe !== '16:9' && tiLe !== '9:16') throw loiHttp(400, 'Tỉ lệ chỉ nhận 16:9 hoặc 9:16');
    const anhLuu = luuAnh(anh);
    const moi = dong.map((s) => Object.assign(viecMoi(s, tiLe, anhLuu), maGui ? { maGui } : {}));
    suaViec('chưa tạo video nào', () => { soViec.viec.push(...moi); });
    guiCho();
    return { them: moi.length, luot: moi.length * LUOT };
  }

  // Các lần Tạo lại của cùng một yêu cầu (nối nhau bằng tuViec) là một họ, tính theo việc gốc.
  function gocCua(v) {
    for (let cha; v.tuViec && (cha = timViec(v.tuViec)); ) v = cha;
    return v.id;
  }

  // Một yêu cầu chỉ có một lần gửi còn hiệu lực: cả họ đều Lỗi mới được gửi thêm. Gọi chồng thì dùng chung một lượt.
  async function taoLai(id) {
    sanSang();
    choGhi('chưa tạo lại');
    const v = timViec(id);
    if (!v) throw loiHttp(404, 'Không tìm thấy việc');
    if (v.trangThai !== 'failed') throw loiHttp(400, 'Chỉ Tạo lại được việc đang Lỗi');
    const goc = gocCua(v);
    let p = dangTaoLai.get(goc);
    if (!p) {
      p = lamTaoLai(v, goc).finally(() => dangTaoLai.delete(goc));
      dangTaoLai.set(goc, p);
    }
    return p;
  }

  async function lamTaoLai(v, goc) {
    const doi = theHe;
    const ho = soViec.viec.filter((x) => gocCua(x) === goc);
    const song = () => ho.find((x) => x.trangThai !== 'failed');
    if (song()) return { id: song().id, trung: true };
    for (const x of ho) if (await noiLaiViecCu(x, doi)) return { id: x.id, theoTiep: true };
    const moi = viecMoi(v.loiNhac, v.tiLe, v.anh || []);
    moi.tuViec = v.id;
    suaViec('chưa tạo lại', () => { soViec.viec.push(moi); });
    guiCho();
    return { id: moi.id };
  }

  // Trước khi gửi lại: lần cũ đã có mã job hay chưa rõ KVAPI nhận chưa thì hỏi lại KVAPI.
  // true: đã nối lại, theo tiếp. false: chắc chắn lần cũ hỏng, gửi mới được. Chưa chắc thì ném lỗi, không gửi.
  async function noiLaiViecCu(x, doi) {
    if (x.maJob ? (x.hongTuXa || x.matClip) : !x.chuaRoGui) return false;
    if (!timKey(x.maKey)) throw loiHttp(409, 'Key của lần gửi trước đã bị xoá nên không hỏi được KVAPI lần đó hỏng hay chưa. Chưa gửi lại để khỏi trừ lượt hai lần. Vẫn cần thì gõ lại lời nhắc để tạo việc mới.');
    let r, ds;
    try {
      if (x.maJob) r = await goi(await khoaTho(x.maKey), `/v1/videos/${encodeURIComponent(x.maJob)}`);
      else ds = await dsJob(x.maKey);
    } catch (e) { throw loiHttp(502, `Chưa hỏi lại được KVAPI (${sach(e.message)}), chưa gửi lại để khỏi trừ lượt hai lần. Thử lại sau.`); }
    choGhi('chưa tạo lại');
    if (doi !== theHe) throw loiHttp(503, 'App vừa nạp lại sổ, chưa tạo lại. Thử lại.'); // x thuộc sổ của đời trước
    if (x.trangThai !== 'failed') return true;
    if (!x.maJob) {
      const g = ghepJob(x, ds);
      if (g.job) { suaViec('chưa nối lại việc cũ', () => noiJob(x, g.job)); return true; }
      if (g.cho) throw loiHttp(409, `${g.cho} Chưa gửi lại để khỏi trừ lượt hai lần.`);
      if (Date.now() - x.guiLuc < choDoiChieuMs) throw loiHttp(409, 'Lần gửi trước mới bị đứt, KVAPI có thể hiện việc này muộn vài phút. Chưa gửi lại để khỏi trừ lượt hai lần, thử lại sau ít phút.');
      return false;
    }
    if (r.ma !== 200 || !r.du) throw loiHttp(502, `KVAPI trả ${r.ma} khi hỏi mã job ${x.maJob}, chưa chắc lần gửi trước đã hỏng. Chưa gửi lại để khỏi trừ lượt hai lần.`);
    if (HONG_TU_XA.has(r.du.status)) { x.hongTuXa = true; luuViec(); return false; }
    suaViec('chưa nối lại việc cũ', () => noiJob(x, { id: x.maJob, status: r.du.status }));
    return true;
  }

  // Việc kẹt (401, 404, gửi không rõ): Người dùng bấm thì ghi Lỗi, mã job vẫn giữ trong sổ.
  function boTheoDoi(id) {
    sanSang();
    choGhi('chưa bỏ theo dõi');
    const v = timViec(id);
    if (!v) throw loiHttp(404, 'Không tìm thấy việc');
    if (XONG.has(v.trangThai)) return;
    if (v.trangThai === 'dang_gui') throw loiHttp(409, 'Đang gửi, đợi vài giây');
    suaViec('chưa bỏ theo dõi', () => {
      v.chuaRoGui = v.trangThai === 'khong_ro'; // Tạo lại phải đối chiếu trước
      ketThuc(v, 'failed', `Người dùng bỏ theo dõi${v.maJob ? ` (mã job ${v.maJob})` : ''}`);
    });
    if (donKey()) luuKey();
  }

  function ketThuc(v, trangThai, loi) {
    v.trangThai = trangThai;
    v.xongLuc = new Date().toISOString();
    if (loi) v.loi = loi; else delete v.loi;
    delete v.ghiChu;
    henHoi.delete(v.id);
    kiemSau(v.maKey);
  }

  // ---------- đối chiếu việc gửi không rõ kết quả ----------
  async function dsJob(maKey) {
    const r = await goi(await khoaTho(maKey), '/v1/videos?limit=500');
    if (r.ma !== 200 || !r.du || !Array.isArray(r.du.data)) throw new Error(`KVAPI trả ${r.ma}`);
    return r.du.data;
  }

  // Tìm job của một việc gửi không rõ kết quả. Không có await: xét và nhận trong cùng một bước.
  // { job } chắc chắn; { cho } chưa phân biệt được, phải đợi; {} là danh sách không có.
  function ghepJob(v, ds) {
    const coTheLa = (x, j) => {
      if (j.prompt !== x.loiNhac) return false;
      if (j.aspect_ratio && !(x.anh || []).length && j.aspect_ratio !== x.tiLe) return false; // có ảnh thì KVAPI có thể theo tỉ lệ ảnh
      const luc = Date.parse(j.created_at), gui = x.guiLuc + (x.lech || 0);
      return !(luc < gui - 120000) && !(luc > gui + TRE_NHAN_MS);
    };
    const daNhan = new Set(soViec.viec.map((x) => x.maJob).filter(Boolean));
    const con = ds.filter((j) => j.id && !daNhan.has(String(j.id)) && coTheLa(v, j)).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    if (!con.length) return {};
    // việc khác cũng chưa rõ kết quả mà job này có thể là của nó
    const tranh = soViec.viec.filter((x) => x !== v && x.maKey === v.maKey && !x.maJob
      && (['dang_gui', 'khong_ro'].includes(x.trangThai) || (x.trangThai === 'failed' && x.chuaRoGui)) && con.some((j) => coTheLa(x, j)));
    if (!tranh.length && con.length === 1) return { job: con[0] };
    if (tranh.some((x) => x.trangThai === 'dang_gui')) return { cho: 'Có việc khác cùng lời nhắc đang gửi, đợi gửi xong mới đối chiếu được.' };
    const khongRo = { cho: `KVAPI có ${con.length} job cùng lời nhắc cho ${tranh.length + 1} việc chưa rõ kết quả, chưa phân biệt được job nào của việc nào nên không đoán.` };
    const nhom = [v, ...tranh];
    const dau = (x) => JSON.stringify([x.tiLe, (x.anh || []).map((a) => a.tep)]);
    // chỉ ghép khi các việc giống hệt nhau (nhận job nào cũng ra đúng video đã đặt) và không có job lạ
    if (con.length > nhom.length || nhom.some((x) => dau(x) !== dau(v))) return khongRo;
    if (con.length === nhom.length) nhom.sort((a, b) => a.guiLuc - b.guiLuc);
    else {
      if (nhom.some((x) => Date.now() - x.guiLuc < choDoiChieuMs)) return khongRo; // job còn thiếu có thể hiện muộn
      nhom.sort((a, b) => (a.trangThai === 'failed') - (b.trangThai === 'failed') || a.guiLuc - b.guiLuc);
    }
    const job = con[nhom.indexOf(v)];
    return job ? { job } : {};
  }

  function noiJob(v, job) {
    v.maJob = String(job.id);
    v.trangThai = job.status === 'generating' ? 'generating' : 'queued';
    delete v.xongLuc; delete v.loi; delete v.chuaRoGui; delete v.ghiChu;
    henHoi.delete(v.id);
    kiemSau(v.maKey);
  }

  // ---------- gửi ----------
  async function guiMotViec(v) {
    const doi = theHe;
    const than = { prompt: v.loiNhac, aspect_ratio: v.tiLe, model: MODEL, duration_seconds: GIAY };
    if (v.anh && v.anh.length) {
      try {
        than.images = v.anh.map((a) => ({ mime_type: a.mime_type, filename: a.filename, data_base64: fs.readFileSync(path.join(thuMucAnh, a.tep)).toString('base64') }));
      } catch { ketThuc(v, 'failed', 'Không đọc được ảnh tham chiếu đã lưu'); luuViec(); return; }
    }
    const daThu = new Set();
    const hong = [];
    // key đang chọn trước, rồi các key khác; tính lại mỗi lượt vì Người dùng có thể vừa đổi, thêm hay xoá key
    const keyKe = () => {
      const ds = keyHien().map((k) => k.id).filter((id) => !daThu.has(id));
      return ds.includes(soKey.chon) ? soKey.chon : ds[0];
    };
    for (let idKey; (idKey = keyKe()); ) {
      let khoa;
      try { khoa = await khoaTho(idKey); } catch (e) {
        if (dung || doi !== theHe || v.trangThai !== 'cho_gui') return;
        daThu.add(idKey); hong.push(`${(timKey(idKey) || {}).ten || 'Key vừa xoá'}: ${e.message}`); continue;
      }
      if (dung || doi !== theHe || v.trangThai !== 'cho_gui') return;
      if (keyKe() !== idKey) continue; // Người dùng đổi key trong lúc mở khoá
      daThu.add(idKey);
      const tenKey = timKey(idKey).ten;
      try { may(); } catch (e) { v.ghiChu = `${e.message}. Chưa gửi, app tự gửi khi cài đặt đọc được.`; throw e; }
      try {
        suaViec('chưa gửi', () => { v.maKey = idKey; v.tenKey = tenKey; v.trangThai = 'dang_gui'; v.guiLuc = Date.now(); v.lech = lech; delete v.ghiChu; });
      } catch (e) { v.ghiChu = `${e.message} App tự gửi khi ghi được.`; throw e; }
      let r;
      dangPost += 1;
      try { r = await goi(khoa, '/v1/videos', than, hanPostMs); } catch (e) {
        if (dung || doi !== theHe) return; // sổ còn ghi đang gửi: đời sau đối chiếu
        const maLoi = (e.cause && e.cause.code) || '';
        if (['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH'].includes(maLoi)) {
          v.trangThai = 'cho_gui'; v.ghiChu = `Chưa nối được KVAPI (${maLoi}), chưa gửi, sẽ thử lại`;
        } else {
          v.trangThai = 'khong_ro'; v.ghiChu = 'Gửi bị đứt giữa chừng, đang đối chiếu với KVAPI (không tự gửi lại)';
        }
        luuViec(); return;
      } finally { dangPost -= 1; }
      if (dung || doi !== theHe) return;
      v.lech = lech;
      const k = timKey(idKey);
      if (r.ma >= 200 && r.ma < 300 && r.du && r.du.id) {
        if (soViec.viec.some((x) => x !== v && x.maJob === String(r.du.id))) {
          v.trangThai = 'khong_ro'; v.ghiChu = 'KVAPI trả mã job đang thuộc việc khác, đang đối chiếu (không tự gửi lại)';
          luuViec(); return;
        }
        noiJob(v, r.du);
        luuViec();
        if (hong.length) {
          // chỉ tự đổi khi key đang chọn chính là key vừa hỏng; Người dùng vừa chọn key khác thì giữ
          const doiKey = soKey.chon !== idKey && daThu.has(soKey.chon) && k && !k.an && !k.xoaCho;
          if (doiKey) soKey.chon = idKey;
          soKey.thongBao = { luc: new Date().toISOString(), chu: `${hong.join('; ')}. ${doiKey ? 'Đã tự chuyển sang key' : 'Việc vừa rồi gửi bằng key'} "${tenKey}".` };
          luuKey();
        }
        return;
      }
      if (r.ma === 401 || r.ma === 402) { // chắc chắn chưa trừ lượt
        const chu = r.ma === 401 ? 'key sai hoặc bị khoá (401)' : 'key hết lượt (402)';
        if (k) {
          const soLuc = k.trang && k.trang.soLuc;
          k.trang = Object.assign({}, k.trang, { tot: false, loi: chu, luc: new Date().toISOString(), tuChoi: r.ma === 401 }, soLuc ? { soLuc } : {});
        }
        hong.push(`Key "${tenKey}": ${chu}`);
        v.trangThai = 'cho_gui';
        luuViec(); luuKey(); kiemSau(idKey); continue;
      }
      if (r.ma === 429) { v.trangThai = 'cho_gui'; v.ghiChu = 'KVAPI đang giới hạn tốc độ (429), sẽ thử lại'; luuViec(); return; }
      if (r.ma >= 400 && r.ma < 500) { ketThuc(v, 'failed', `KVAPI từ chối (${r.ma}): ${r.loi}`); luuViec(); return; }
      v.trangThai = 'khong_ro'; v.ghiChu = `KVAPI trả ${r.ma} không rõ đã nhận chưa, đang đối chiếu (không tự gửi lại)`;
      luuViec(); return;
    }
    if (!hong.length) { ketThuc(v, 'failed', 'Không còn API Key nào, thêm key rồi bấm Tạo lại'); luuViec(); return; }
    const chu = `${hong.join('; ')}. Thêm hoặc đổi key rồi bấm Tạo lại.`;
    ketThuc(v, 'failed', chu);
    soKey.thongBao = { luc: new Date().toISOString(), chu };
    luuViec(); luuKey();
  }

  // Gửi lần lượt từng việc; gọi chồng thì dùng chung một lượt.
  function guiCho() {
    if (dangGui || dung || !soViec) return dangGui || Promise.resolve();
    dangGui = (async () => {
      await null; // để dangGui được gán trước khi khối finally xoá nó
      const daThu = new Set();
      try { for (;;) {
        if (dung) return;
        const v = soViec.viec.find((x) => x.trangThai === 'cho_gui' && !daThu.has(x.id));
        if (!v) return;
        daThu.add(v.id);
        if (Date.now() - Date.parse(v.tao) > hanChoGuiMs) { ketThuc(v, 'failed', 'Chờ gửi quá lâu nên không tự gửi nữa, bấm Tạo lại nếu vẫn cần'); luuViec(); continue; }
        await guiMotViec(v);
        if (v.trangThai === 'cho_gui') return; // mất mạng hay 429: chờ nhịp sau
      } } catch (e) { console.error(`Muse API gửi lỗi: ${sach(e.message)}`); } finally { dangGui = null; } // xoá ngay lúc thoát: việc thêm sau đó mở lượt mới, không bị bỏ sót
    })();
    return dangGui;
  }

  // ---------- hỏi kết quả và tải về ----------
  async function taiVe(khoa, job, dich) {
    const laMp4 = (b) => b.length >= 1000 && b.subarray(4, 8).toString('latin1') === 'ftyp';
    if (fs.existsSync(dich) && laMp4(fs.readFileSync(dich))) return fs.statSync(dich).size; // tắt ngay sau khi đặt tệp
    const nguon = [job.url, job.download_url].filter(Boolean);
    if (!nguon.length) throw new Error('Việc xong mà chưa có đường tải');
    let loi = '';
    for (const u of nguon) {
      try {
        const url = new URL(u, may());
        const cungMay = url.origin === may();
        const res = await fetch(url, { headers: cungMay ? { Authorization: `Bearer ${khoa}` } : {}, signal: AbortSignal.timeout(180000) });
        if (!res.ok) { loi = `tải trả ${res.status}`; continue; }
        const du = Buffer.from(await res.arrayBuffer());
        if (!laMp4(du)) { loi = `tệp tải về không phải mp4 (${du.length} byte)`; continue; }
        fs.mkdirSync(path.dirname(dich), { recursive: true });
        const tam = `${dich}.part`;
        fs.writeFileSync(tam, du);
        // Không bao giờ ghi đè clip đã có. Ổ exFAT, FAT32 hay ổ mạng không có link() thì đổi tên.
        try { fs.linkSync(tam, dich); } catch (e) {
          if (e.code === 'EEXIST' || fs.existsSync(dich)) throw e;
          fs.renameSync(tam, dich);
        } finally { fs.rmSync(tam, { force: true }); }
        return du.length;
      } catch (e) { loi = e.message; }
    }
    throw new Error(loi);
  }

  async function hoiMotViec(v) {
    const doi = theHe;
    const sau = (ms, ghiChu) => { if (ghiChu) v.ghiChu = ghiChu; else delete v.ghiChu; henHoi.set(v.id, Date.now() + ms); };
    // sau mỗi lần chờ: app đã dừng, hay Người dùng vừa bỏ theo dõi thì không động vào việc nữa
    const thoi = () => dung || doi !== theHe || XONG.has(v.trangThai);
    if (v.trangThai === 'khong_ro') {
      let ds;
      try { ds = await dsJob(v.maKey); } catch (e) { if (!thoi()) sau(nhipMs * 3, `Gửi bị đứt, chưa đối chiếu được (${sach(e.message)}), sẽ hỏi lại`); return; }
      if (thoi()) return;
      const g = ghepJob(v, ds);
      if (g.job) { noiJob(v, g.job); return; }
      if (g.cho) { sau(nhipMs, `${g.cho} Đang đối chiếu tiếp, không tự gửi lại.`); return; }
      if (Date.now() - v.guiLuc < choDoiChieuMs) { sau(nhipMs, 'Gửi bị đứt, đang đối chiếu với KVAPI (không tự gửi lại)'); return; }
      v.chuaRoGui = true;
      ketThuc(v, 'failed', 'Gửi bị đứt và KVAPI không có việc này. App không tự gửi lại, bấm Tạo lại nếu muốn gửi.');
      return;
    }
    const k = timKey(v.maKey);
    let khoa, r;
    try {
      khoa = await khoaTho(v.maKey);
      r = await goi(khoa, `/v1/videos/${encodeURIComponent(v.maJob)}`);
    } catch (e) { if (!thoi()) sau(nhipMs * 3, `Chưa hỏi được KVAPI (${sach(e.message)}), vẫn giữ mã job`); return; }
    if (thoi()) return;
    if (r.ma === 401) { sau(nhipMs * 12, `Key "${k ? k.ten : ''}" bị từ chối (401) nên chưa xem được việc này. Vẫn giữ mã job, sẽ hỏi lại.`); return; }
    if (r.ma === 404) { sau(nhipMs * 12, 'KVAPI báo không tìm thấy (404) bằng key đã tạo. Vẫn giữ mã job, sẽ hỏi lại.'); return; }
    if (r.ma !== 200 || !r.du) { sau(nhipMs * 3, `KVAPI trả ${r.ma}, sẽ hỏi lại`); return; }
    const job = r.du;
    if (HONG_TU_XA.has(job.status)) { v.hongTuXa = true; ketThuc(v, 'failed', sach(job.error) || 'KVAPI báo lỗi, không nêu lý do'); return; }
    if (job.status !== 'done') { v.trangThai = job.status === 'generating' ? 'generating' : 'queued'; sau(nhipMs); return; }
    v.trangThai = 'cho_tai';
    v.hetHan = job.expires_at || null;
    luuViec();
    const d = new Date(v.tao);
    const hai = (n) => String(n).padStart(2, '0');
    const ten = `${d.getFullYear()}${hai(d.getMonth() + 1)}${hai(d.getDate())}-${v.id}.mp4`;
    const dich = path.join(thuVien(), 'muse-api', 'clip', ten);
    try {
      dangTai += 1;
      const n = await taiVe(khoa, job, dich).finally(() => { dangTai -= 1; });
      if (thoi()) return;
      v.tep = path.relative(thuVien(), dich).replace(/\\/g, '/');
      v.duongDan = dich;
      v.byte = n;
      ketThuc(v, 'done');
    } catch (e) {
      if (thoi()) return;
      const het = Date.parse(v.hetHan || '');
      if (het && Date.now() + lech > het) { v.matClip = true; ketThuc(v, 'failed', `Link đã hết hạn trước khi tải được (${sach(e.message)})`); }
      else sau(nhipMs * 6, `Xong trên KVAPI nhưng chưa tải về được (${sach(e.message)}), sẽ tải lại`);
    }
  }

  function hoiTiep() {
    if (dangHoi || dung || !soViec) return dangHoi || Promise.resolve();
    dangHoi = (async () => {
      const doiHe = theHe;
      let doi = false;
      for (const v of soViec.viec) {
        if (dung || doiHe !== theHe) return;
        if (!['queued', 'generating', 'cho_tai', 'khong_ro'].includes(v.trangThai)) continue;
        if ((henHoi.get(v.id) || 0) > Date.now()) continue;
        const truoc = JSON.stringify(v);
        await hoiMotViec(v);
        if (dung || doiHe !== theHe) return;
        if (JSON.stringify(v) !== truoc) { luuViec(); doi = true; }
      }
      if (doi && donKey()) luuKey();
    })().catch((e) => { console.error(`Muse API hỏi kết quả lỗi: ${sach(e.message)}`); }).finally(() => { dangHoi = null; });
    return dangHoi;
  }

  async function vong() {
    ghiBu();
    await Promise.all([guiCho(), hoiTiep()]);
  }

  function chay() {
    dung = false;
    if (henGio) return;
    nap(); // đọc lại đĩa: tiến trình cũ vừa nhả cổng có thể đã ghi thêm
    if (loiSo) console.error(loiSo);
    vong();
    henGio = setInterval(() => { vong(); }, nhipMs);
    henGio.unref();
  }
  function dungLai() {
    ghiBu();
    dung = true;
    theHe += 1;
    if (henGio) clearInterval(henGio);
    henGio = null;
    for (const h of henKiem.values()) clearTimeout(h);
    henKiem.clear();
  }
  // đang gửi hay đang tải thì hoãn nạp mã (F5) để không cắt ngang
  const dangBan = () => dangPost > 0 || dangTai > 0;

  // ---------- API ----------
  async function trangThai({ giaoDien = false } = {}) {
    try { sanSang(); } catch { /* lỗi đọc sổ nằm trong loiSo */ }
    if (loiSo) return { loiSo, keys: [], viec: [], dem: null, luotMoiVideo: LUOT };
    if (giaoDien) kiemDinhKy(); // chạy nền, không chờ
    const keys = soKey.keys.filter((k) => !k.an).map((k) => ({
      id: k.id, ten: k.ten, che: `••••${k.duoi}`, chon: soKey.chon === k.id, choXoa: Boolean(k.xoaCho),
      dangDung: viecCanKey(k.id).length, trang: k.trang || null, dangKiem: dangKiem.has(k.id),
    }));
    const hoSong = new Set(soViec.viec.filter((v) => v.trangThai !== 'failed').map(gocCua));
    const dem = { tatCa: soViec.viec.length, dangChay: 0, hoanTat: 0, loi: 0 };
    const viec = soViec.viec.map((v) => {
      const nhom = v.trangThai === 'done' ? 'hoan_tat' : v.trangThai === 'failed' ? 'loi' : 'dang_chay';
      dem[nhom === 'hoan_tat' ? 'hoanTat' : nhom === 'loi' ? 'loi' : 'dangChay'] += 1;
      const coTep = v.duongDan && fs.existsSync(v.duongDan);
      return {
        id: v.id, loiNhac: v.loiNhac, tiLe: v.tiLe, giay: v.giay, soAnh: (v.anh || []).length,
        trangThai: v.trangThai, nhom, tao: v.tao, xongLuc: v.xongLuc || null,
        tenKey: (timKey(v.maKey) || {}).ten || v.tenKey || '', maJob: v.maJob || '',
        loi: v.loi || '', ghiChu: v.ghiChu || '',
        daTaoLai: v.trangThai === 'failed' && hoSong.has(gocCua(v)),
        tep: coTep ? v.duongDan : '', media: coTep ? Buffer.from(v.duongDan, 'utf8').toString('base64url') : '',
        matTep: Boolean(v.duongDan) && !coTep,
      };
    }).reverse();
    return { loiSo: '', keys, viec, dem, luotMoiVideo: LUOT, thongBao: soKey.thongBao || null, may: may() };
  }

  function docThan(req) {
    return new Promise((ok, loi) => {
      const manh = [];
      let tong = 0;
      req.on('data', (c) => {
        tong += c.length;
        if (tong > TOI_DA_THAN) { manh.length = 0; return; }
        manh.push(c);
      });
      req.on('end', () => {
        if (tong > TOI_DA_THAN) return loi(loiHttp(413, 'Ảnh gửi lên quá lớn (tổng tối đa 64 MB)'));
        try { ok(JSON.parse(Buffer.concat(manh).toString('utf8') || '{}') || {}); } catch { loi(loiHttp(400, 'JSON không hợp lệ')); }
      });
      req.on('error', loi);
    });
  }

  async function xuLy(req, res, urlObj, sendJson) {
    const duong = urlObj.pathname.slice('/api/muse-api/'.length);
    try {
      if (req.method === 'GET' && duong === 'trang-thai') return sendJson(res, 200, { ok: true, ...(await trangThai({ giaoDien: urlObj.searchParams.get('giaoDien') === '1' })) });
      if (req.method === 'POST') {
        const b = await docThan(req);
        const id = String(b.id || '');
        let kq;
        if (duong === 'key') kq = await luuKeyMoi({ id, ten: b.ten, khoa: b.khoa });
        else if (duong === 'key/chon') kq = chonKey(id);
        else if (duong === 'key/xoa') kq = xoaKey(id);
        else if (duong === 'key/kiem') kq = { trang: await kiemKey(id) };
        else if (duong === 'tao') kq = await tao(b);
        else if (duong === 'tao-lai') kq = await taoLai(id);
        else if (duong === 'bo-theo-doi') kq = boTheoDoi(id);
        else return sendJson(res, 404, { ok: false, error: 'Không tìm thấy API' });
        return sendJson(res, 200, { ok: true, ...(kq || {}) });
      }
      return sendJson(res, 404, { ok: false, error: 'Không tìm thấy API' });
    } catch (e) {
      return sendJson(res, e.http || 500, { ok: false, error: sach(e.message) });
    }
  }

  // Chỉ tệp nằm trong sổ mới được xem hay mở, kể cả khi người dùng đã đổi thư mục video.
  const laClip = (tep) => Boolean(soViec) && soViec.viec.some((v) => v.duongDan && path.resolve(v.duongDan) === tep);

  return {
    xuLy, chay, dung: dungLai, vong, dangBan, laClip,
    trangThai, tao, taoLai, boTheoDoi, luuKey: luuKeyMoi, chonKey, xoaKey, kiemKey,
  };
}

module.exports = { taoMuseApi, hopLeKhoa, laChe };
