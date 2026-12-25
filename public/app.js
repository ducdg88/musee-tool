'use strict';
// Giao diện MUSEE TOOL. Công thức nằm ở cong-thuc.js, dữ liệu ngách lấy từ /api/presets.
function $(id) { return document.getElementById(id); }

function toast(msg, type = 'ok') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  $('toastWrap').appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

async function api(url, opts = {}) {
  const res = await fetch(url, Object.assign({
    headers: { 'Content-Type': 'application/json' },
  }, opts));
  const data = await res.json().catch(() => ({ ok: false, error: 'Lỗi đọc JSON' }));
  if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function appConfirm(message, title = 'Xác nhận thao tác', okLabel = 'Xác nhận') {
  return new Promise((resolve) => {
    const modal = $('appConfirmModal');
    if (!modal) return resolve(true);
    $('appConfirmTitle').textContent = title;
    $('appConfirmMsg').textContent = message;
    $('btnAppConfirmOk').textContent = okLabel;
    const cleanup = (val) => {
      modal.classList.remove('open');
      $('btnAppConfirmOk').onclick = null;
      $('btnAppConfirmCancel').onclick = null;
      resolve(val);
    };
    $('btnAppConfirmOk').onclick = () => cleanup(true);
    $('btnAppConfirmCancel').onclick = () => cleanup(false);
    modal.classList.add('open');
  });
}

// sua: các cảnh đang chỉnh dở của từng ngách, giữ tới khi lưu, bấm Bỏ chỉnh sửa hoặc đóng thẻ
const st = { khung: null, niches: [], canhMoi: null, thumbs: [], sua: new Map(), canh: 0, loiNgach: '' };
const TAB = {
  'cong-thuc': ['Công thức & Góc quay', 'Chọn một ngách mẫu, bấm cảnh gợi ý, chỉnh theo ý bạn rồi lấy lời nhắc.'],
  ngach: ['Xây ngách của bạn', 'Dùng cùng công thức 6 nhịp với ngách mẫu để làm bất kỳ chủ đề nào.'],
  'muse-api': ['Muse API: tạo video Muse 2, 10 giây', 'Dán API Key của bạn, gõ lời nhắc, video tự về máy.'],
  thumb: ['Thumbnail A/B/C', 'Ba hướng hình cho cùng một video để thử xem hướng nào được bấm nhiều hơn.'],
  'cai-dat': ['Cài đặt', ''],
};
function moTab(tab) {
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tab}`));
  [$('pageTitle').textContent, $('pageSub').textContent] = TAB[tab];
  if (tab === 'muse-api') maTai();
  if (tab === 'cai-dat') taiCaiDat().catch((e) => toast(e.message, 'err'));
}
document.querySelectorAll('.nav-btn').forEach((b) => b.addEventListener('click', () => moTab(b.dataset.tab)));
const bam = (id, viec) => $(id).addEventListener('click', async () => { try { await viec(); } catch (e) { toast(e.message, 'err'); } });
const tuyChon = (ds) => ds.map((x) => `<option value="${escapeHtml(x.id)}">${escapeHtml(x.name)}</option>`).join('');

// ---------- Công thức & Góc quay ----------
const O_CANH = { start: 'vsStart', action: 'vsAction', contact: 'vsContact', direction: 'vsDirection', environment: 'vsEnv', ending: 'vsEnd', angle: 'vsAngle', move: 'vsMove', light: 'vsLight' };
const ngachDangChon = () => st.niches.find((n) => n.id === $('vsNiche').value) || st.niches[0];
const canhTrenForm = () => Object.fromEntries(Object.entries(O_CANH).map(([k, id]) => [k, $(id).value]));
// chỉnh dở sống qua F5 trong cùng thẻ trình duyệt
const giuChinhDo = () => { try { sessionStorage.setItem('chinhDo', JSON.stringify([...st.sua])); } catch { /* không lưu được thì chỉ mất khi tải lại trang */ } };
try { st.sua = new Map(JSON.parse(sessionStorage.getItem('chinhDo') || '[]')); } catch { /* bỏ qua bản hỏng */ }
const cacCanh = (n) => st.sua.get(n.id) || n.sceneSuggestions;
function ghiChinhSua() {
  const n = ngachDangChon();
  if (!st.sua.has(n.id)) st.sua.set(n.id, n.sceneSuggestions.map((c) => ({ ...c })));
  Object.assign(st.sua.get(n.id)[st.canh], canhTrenForm());
  giuChinhDo();
}
function vePrompt() {
  const c = canhTrenForm();
  const n = ngachDangChon();
  $('btnLuuCanh').disabled = !st.sua.has(n.id);
  $('btnBoSua').hidden = !st.sua.has(n.id);
  $('btnLuuCanh').textContent = n.rieng ? 'Lưu chỉnh sửa' : 'Lưu thành ngách của bạn';
  $('vsPromptOut').value = c.action.trim() ? CongThuc.ghepPrompt(c, st.khung, n.styleRule, $('vsFormat').value) : '';
}
function dienCanh(i) {
  st.canh = i;
  const c = cacCanh(ngachDangChon())[i];
  for (const [k, id] of Object.entries(O_CANH)) $(id).value = c[k] || '';
  document.querySelectorAll('#vsSceneChips .chip').forEach((b, j) => b.classList.toggle('active', i === j));
  vePrompt();
}
function veCanhGoiY() {
  $('vsSceneChips').innerHTML = ngachDangChon().sceneSuggestions.map((c, i) => `<button type="button" class="chip" data-canh="${i}">${escapeHtml(c.title)}</button>`).join('');
  dienCanh(0);
}
$('vsNiche').addEventListener('change', veCanhGoiY);
$('vsSceneChips').addEventListener('click', (e) => { const b = e.target.closest('[data-canh]'); if (b) dienCanh(Number(b.dataset.canh)); });
Object.values(O_CANH).forEach((id) => $(id).addEventListener('input', () => { ghiChinhSua(); vePrompt(); }));
$('vsFormat').addEventListener('input', vePrompt);
function canhDayDu() {
  const ds = cacCanh(ngachDangChon());
  const thieu = ds.find((c) => !c.action.trim());
  if (thieu) throw new Error(`Cảnh "${thieu.title}" chưa có Hành động chính`);
  return ds;
}
bam('btnBoSua', async () => {
  const n = ngachDangChon();
  if (!(await appConfirm(`Bỏ phần đang chỉnh của ngách "${n.name}" và trở về bản đã lưu?`, 'Bỏ chỉnh sửa', 'Bỏ chỉnh sửa'))) return;
  st.sua.delete(n.id);
  giuChinhDo();
  dienCanh(st.canh);
});
bam('btnLuuCanh', async () => {
  const n = ngachDangChon(), i = st.canh;
  if (!st.sua.has(n.id)) return;
  const niche = { ...n, name: n.rieng ? n.name : `${n.name.slice(0, 60)} (của tôi)`, sceneSuggestions: canhDayDu() };
  const nut = $('btnLuuCanh');
  nut.disabled = true;
  let r;
  try { r = await api('/api/ngach', { method: 'POST', body: JSON.stringify(n.rieng ? { id: n.id, niche } : { niche }) }); } catch (e) { nut.disabled = false; throw e; }
  st.sua.delete(n.id);
  giuChinhDo();
  await taiNgach(r.ids[0]);
  dienCanh(i);
  toast(n.rieng ? 'Đã lưu chỉnh sửa' : `Đã lưu thành ngách "${niche.name}"`);
});

function sangMuseApi(dong) {
  const cu = $('maLoiNhac').value.trim();
  $('maLoiNhac').value = (cu ? `${cu}\n` : '') + dong.join('\n');
  $('maTiLe').value = $('vsFormat').value;
  $('maLoiNhac').dispatchEvent(new Event('input'));
  moTab('muse-api');
  toast(`Đã điền ${dong.length} lời nhắc, chưa gửi. Bấm Tạo khi sẵn sàng.`);
}
const promptBatBuoc = () => { const p = $('vsPromptOut').value; if (!p) throw new Error('Hãy điền Hành động chính trước'); return p; };
bam('btnCopyPrompt', async () => { await navigator.clipboard.writeText(promptBatBuoc()); toast('Đã copy lời nhắc'); });
bam('btnGuiMotCanh', () => sangMuseApi([promptBatBuoc()]));
bam('btnGuiCaNgach', () => { const n = ngachDangChon(); sangMuseApi(canhDayDu().map((c) => CongThuc.ghepPrompt(c, st.khung, n.styleRule, $('vsFormat').value))); });

// ---------- Xây ngách của bạn ----------
const O_NGACH = { chuThe: 'ngChuThe', boiCanh: 'ngBoiCanh', hanhDong: 'ngHanhDong', chiTiet: 'ngChiTiet', caoTrao: 'ngCaoTrao' };
bam('btnSinhNgach', () => {
  const traLoi = Object.fromEntries(Object.entries(O_NGACH).map(([k, id]) => [k, $(id).value]));
  if (!$('ngTen').value.trim()) throw new Error('Hãy đặt tên ngách');
  const sceneSuggestions = CongThuc.sinhCanh(st.khung, traLoi);
  st.canhMoi = { name: $('ngTen').value, styleRule: st.khung.phongCach.find((p) => p.id === $('ngPhongCach').value).styleRule, sceneSuggestions };
  $('ngXemTruoc').innerHTML = sceneSuggestions.map((c) => `<div class="mini-list-item"><strong>${escapeHtml(c.title)}</strong><div>${escapeHtml(c.action)}</div></div>`).join('');
  $('btnLuuNgach').disabled = false;
});
['ngTen', 'ngPhongCach', ...Object.values(O_NGACH)].forEach((id) => $(id).addEventListener('input', () => { st.canhMoi = null; $('btnLuuNgach').disabled = true; }));
bam('btnLuuNgach', async () => {
  if (!st.canhMoi) return;
  $('btnLuuNgach').disabled = true;
  let r;
  try { r = await api('/api/ngach', { method: 'POST', body: JSON.stringify({ niche: st.canhMoi }) }); } catch (e) { $('btnLuuNgach').disabled = false; throw e; }
  st.canhMoi = null;
  await taiNgach(r.ids[0]);
  moTab('cong-thuc');
  toast('Đã lưu ngách, chỉnh cảnh nào thì bấm Lưu chỉnh sửa');
});
function veNgachRieng() {
  const ds = st.niches.filter((n) => n.rieng);
  if (st.loiNgach) { $('dsNgachRieng').innerHTML = `<div class="ma-loi">${escapeHtml(st.loiNgach)}</div>`; $('btnXuatNgach').disabled = true; return; }
  $('dsNgachRieng').innerHTML = ds.length ? ds.map((n) => `<div class="ma-viec-dong" style="padding:6px 0;"><span class="ma-chu">${escapeHtml(n.name)} (${n.sceneSuggestions.length} cảnh)</span>
    <button type="button" class="btn btn-sm" data-ng="dung" data-id="${escapeHtml(n.id)}">Dùng</button><button type="button" class="btn btn-sm btn-danger" data-ng="xoa" data-id="${escapeHtml(n.id)}">Xoá</button></div>`).join('')
    : '<div class="ma-phu">Bạn chưa lưu ngách nào.</div>';
  $('btnXuatNgach').disabled = !ds.length;
}
$('dsNgachRieng').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-ng]');
  if (!b) return;
  const n = st.niches.find((x) => x.id === b.dataset.id);
  try {
    if (b.dataset.ng === 'dung') { $('vsNiche').value = n.id; veCanhGoiY(); moTab('cong-thuc'); return; }
    if (!(await appConfirm(`Xoá ngách "${n.name}"? Không lấy lại được trừ khi bạn đã xuất ra tệp.`, 'Xoá ngách', 'Xoá'))) return;
    await api('/api/ngach/xoa', { method: 'POST', body: JSON.stringify({ id: n.id }) });
    await taiNgach();
    toast('Đã xoá ngách');
  } catch (err) { toast(err.message, 'err'); }
});
bam('btnXuatNgach', () => {
  const niches = st.niches.filter((n) => n.rieng).map(({ id, rieng, ...n }) => n);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ niches }, null, 2)], { type: 'application/json' }));
  a.download = 'ngach-cua-toi.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
bam('btnNhapNgach', () => $('tepNgach').click());
$('tepNgach').addEventListener('change', async () => {
  const tep = $('tepNgach').files[0];
  $('tepNgach').value = '';
  if (!tep) return;
  try {
    let du;
    try { du = JSON.parse(await tep.text()); } catch { throw new Error('Tệp này không phải JSON'); }
    if (!Array.isArray(du.niches)) throw new Error('Tệp này không phải tệp ngách của MUSEE TOOL');
    const r = await api('/api/ngach', { method: 'POST', body: JSON.stringify({ niches: du.niches }) });
    await taiNgach();
    toast(`Đã nhập ${r.ids.length} ngách`);
  } catch (e) { toast(e.message, 'err'); }
});

// ---------- Thumbnail ----------
bam('btnGenThumbs', () => {
  const chuThe = $('thSubject').value.trim(), diemNhan = $('thHook').value.trim();
  if (!chuThe || !diemNhan) throw new Error('Hãy điền chủ thể và khoảnh khắc điểm nhấn');
  st.thumbs = CongThuc.ghepThumbnail(st.khung, { ngach: st.niches.find((n) => n.id === $('thNiche').value).name, chuThe, diemNhan });
  $('thumbResults').innerHTML = st.thumbs.map((t, i) => `<div class="card"><strong>${escapeHtml(t.label)}</strong><div class="ma-phu">${escapeHtml(t.goal)}</div>
    <textarea class="textarea code" rows="7" readonly>${escapeHtml(t.prompt)}</textarea><button type="button" class="btn btn-sm btn-primary" data-thumb="${i}">Copy bản ${escapeHtml(t.variant)}</button></div>`).join('');
});
$('thumbResults').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-thumb]');
  if (!b) return;
  try { await navigator.clipboard.writeText(st.thumbs[Number(b.dataset.thumb)].prompt); toast('Đã copy'); } catch { toast('Không copy được, hãy bôi đen rồi copy tay', 'err'); }
});

// ---------- Cài đặt ----------
async function taiCaiDat() {
  const r = await api('/api/cai-dat');
  $('cdMayChu').value = r.caiDat.mayChu;
  $('cdThuMuc').value = r.caiDat.thuMucVideo;
  $('cdDangDung').textContent = `Đang lưu video vào: ${r.thuMucDangDung}`;
}
bam('btnLuuCaiDat', async () => {
  await api('/api/cai-dat', { method: 'POST', body: JSON.stringify({ mayChu: $('cdMayChu').value, thuMucVideo: $('cdThuMuc').value }) });
  await taiCaiDat();
  toast('Đã lưu cài đặt');
});
bam('btnTatApp', async () => {
  if (!(await appConfirm('Tắt app? Việc đang chạy trên máy chủ API vẫn chạy tiếp, mở lại app sẽ tự theo dõi và tải video về.', 'Tắt app', 'Tắt app'))) return;
  await api('/api/tat', { method: 'POST', body: '{}' });
  toast('Đã tắt app. Mở lại bằng chay.cmd');
});
bam('btnMoThuMuc', () => api('/api/open-folder', { method: 'POST', body: '{}' }));

// ---------- Mục Muse API ----------
const maUi = { du: null, loc: 'tat_ca', gioiHan: 20, suaId: '', maGui: '', dangTai: false, moVideo: new Set(), moChu: new Set(), henLai: 0, lucLai: 0 };
const MA_NHAN = {
  cho_gui: ['Chờ gửi', 'warn'], dang_gui: ['Đang gửi', 'info'], khong_ro: ['Đang đối chiếu', 'warn'],
  queued: ['Đang chờ', 'info'], generating: ['Đang tạo', 'info'], cho_tai: ['Đang tải về', 'info'],
  done: ['Hoàn tất', 'ok'], failed: ['Lỗi', 'err'],
};

function maGio(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('vi-VN', { hour12: false });
}

function maCanNap(chu) {
  $('maCanNap').textContent = chu;
  $('maCanNap').hidden = !chu;
  $('maNoiDung').hidden = Boolean(chu);
}

async function maTai() {
  if (maUi.dangTai) return;
  maUi.dangTai = true;
  try {
    // giaoDien=1: chỉ lượt đọc từ giao diện mới làm máy chủ hỏi hạn mức định kỳ
    const res = await fetch('/api/muse-api/trang-thai?giaoDien=1');
    const du = await res.json();
    if (!res.ok || du.ok === false) return maCanNap(du.error || `Lỗi HTTP ${res.status}`);
    if (du.loiSo) return maCanNap(du.loiSo);
    maCanNap('');
    maUi.du = du;
    maVe();
    // đang hỏi hạn mức ở nền: đọc lại sớm để thấy số mới
    clearTimeout(maUi.henLai);
    if (du.keys.some((k) => k.dangKiem) && $('tab-muse-api').classList.contains('active')) maUi.henLai = setTimeout(maTai, 1200);
  } catch {
    toast('Chưa nối được máy chủ MUSEE TOOL', 'err');
  } finally {
    maUi.dangTai = false;
  }
}

async function maGoi(duong, than) {
  const r = await api(`/api/muse-api/${duong}`, { method: 'POST', body: JSON.stringify(than) });
  maUi.dangTai = false;
  await maTai();
  return r;
}

function maDongPrompt() {
  return $('maLoiNhac').value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

function maUocTinh() {
  const n = maDongPrompt().length;
  const luot = (maUi.du && maUi.du.luotMoiVideo) || 2;
  $('maUocTinh').textContent = n
    ? `Model muse-2, 10 giây. ${n} video, sẽ tốn ${n * luot} lượt.`
    : `Model muse-2, 10 giây, mỗi video ${luot} lượt.`;
  $('maBtnTao').textContent = n ? `Tạo ${n} video (${n * luot} lượt)` : 'Tạo';
  maHanMucDangDung(n * luot);
}

const maSo = (x) => (typeof x === 'number' ? x.toLocaleString('vi-VN') : 'không rõ');

// Đọc hạn mức của một key: chữ và mức cảnh báo ('' bình thường, 'warn' sắp hết, 'err' hết).
function maHanMuc(k) {
  const t = k.trang;
  if (!t || t.tuChoi) return null;
  const con = typeof t.conLuot === 'number' ? t.conLuot : null;
  const tong = typeof t.tongLuot === 'number' ? t.tongLuot : null;
  const han = t.hetHan ? Date.parse(t.hetHan) : NaN;
  const conLai = han - Date.now();
  let muc = '';
  if ((con != null && con < 10) || conLai < 3 * 86400000) muc = 'warn';
  if ((con != null && con <= 0) || conLai <= 0) muc = 'err';
  let hanChu = 'không rõ';
  if (t.hetHan) hanChu = Number.isNaN(han) ? String(t.hetHan) : `${maGio(t.hetHan)}${conLai <= 0 ? ' (đã hết hạn)' : ''}`;
  else if (t.coHetHan) hanChu = 'Không giới hạn ngày';
  return {
    con, tong, muc, hanChu,
    video: con == null ? null : Math.max(0, Math.floor(con / 2)),
    luc: t.soLuc || '',
  };
}

function maKhoiHanMuc(k) {
  const h = maHanMuc(k);
  if (!h) {
    const chu = k.trang && k.trang.tuChoi ? 'không xem được vì KVAPI từ chối key này.' : (k.dangKiem ? 'đang hỏi KVAPI...' : 'chưa có số.');
    return `<div class="ma-han"><strong>Hạn mức</strong> <span class="ma-phu">${chu}</span></div>`;
  }
  const t = k.trang;
  const tk = t.thongKe || {};
  const pct = h.con != null && h.tong > 0 ? Math.min(100, Math.max(0, (h.con / h.tong) * 100)) : null;
  const goi = [t.goi, t.kieuGoi].filter(Boolean).join(', ') || 'không rõ';
  const luc = h.luc ? `Cập nhật lúc ${maGio(h.luc)}${t.tot === null ? ', lần kiểm sau đó chưa được' : ''}` : 'Chưa rõ số được đo lúc nào';
  return `<div class="ma-han ${h.muc}">
    <div><strong>Hạn mức</strong> <span class="ma-han-so">Còn ${escapeHtml(maSo(h.con))} / Tổng ${escapeHtml(maSo(h.tong))} lượt</span></div>
    ${pct == null ? '' : `<div class="ma-han-thanh"><span style="width:${pct.toFixed(1)}%"></span></div>`}
    <div>${h.video == null ? 'Không rõ còn làm được bao nhiêu video.' : `Làm được khoảng <strong>${escapeHtml(maSo(h.video))}</strong> video Muse 2, 10 giây`}</div>
    <div class="ma-phu">${escapeHtml(`Gói: ${goi} · Hạn dùng: ${h.hanChu}`)}</div>
    <div class="ma-phu">${escapeHtml(`Theo KVAPI: đã tạo ${maSo(tk.jobs)}, xong ${maSo(tk.done)}, lỗi ${maSo(tk.failed)}`)}</div>
    <div class="ma-phu">${escapeHtml(luc)}</div>
  </div>`;
}

// Dòng tóm tắt của key đang dùng ngay trên nút Tạo. Chỉ báo trước, không khoá nút vì app có thể chuyển key.
function maHanMucDangDung(canLuot) {
  const k = maUi.du && maUi.du.keys.find((x) => x.chon);
  const h = k && maHanMuc(k);
  const hop = $('maHanDung');
  hop.hidden = !k;
  if (!k) return;
  let chu = `Key đang dùng "${k.ten}": `;
  if (!h) chu += k.trang && k.trang.tuChoi ? 'bị KVAPI từ chối.' : 'chưa có hạn mức.';
  else {
    chu += `còn ${maSo(h.con)} / ${maSo(h.tong)} lượt${h.video == null ? '' : `, khoảng ${maSo(h.video)} video`}.`;
    if (h.hanChu.endsWith('(đã hết hạn)')) chu += ' Key đã hết hạn.';
    else if (k.trang.hetHan && h.muc) chu += ` Hạn dùng: ${h.hanChu}.`;
    if (h.luc) chu += ` Cập nhật lúc ${maGio(h.luc)}.`;
  }
  const thieu = Boolean(h && h.con != null && canLuot > h.con);
  if (thieu) chu += ` Sắp tốn ${maSo(canLuot)} lượt, nhiều hơn số còn của key này. App có thể chuyển sang key kế.`;
  hop.textContent = chu;
  hop.className = `ma-han-dung ${(h && h.muc) || (k.trang && k.trang.tuChoi ? 'err' : (thieu ? 'warn' : ''))}`;
}

function maTheKey(k) {
  const t = k.trang;
  let trang = '<span class="ma-phu">Chưa kiểm tra</span>';
  if (t) {
    if (t.tot === false) trang = `<span class="badge err">${escapeHtml(t.loi || `Key không dùng được (${t.tinhTrang || 'không rõ'})`)}</span>`;
    else if (t.tot) trang = `<span class="badge ok">Còn sống</span> <span class="ma-phu">${escapeHtml(`kiểm lúc ${maGio(t.luc)}`)}</span>`;
    else trang = `<span class="badge warn">${escapeHtml(t.loi || 'Chưa kiểm được')}</span>`;
  }
  const id = escapeHtml(k.id);
  return `<div class="ma-key${k.chon ? ' chon' : ''}">
    <div class="ma-key-dau"><strong>${escapeHtml(k.ten)}</strong> <code>${escapeHtml(k.che)}</code>
      ${k.chon ? '<span class="badge ok">Đang dùng</span>' : ''}
      ${k.choXoa ? '<span class="badge warn">Sẽ xoá khi việc xong</span>' : ''}
      ${k.dangDung ? `<span class="badge info">${Number(k.dangDung)} việc đang chạy</span>` : ''}</div>
    <div>${trang}</div>
    ${maKhoiHanMuc(k)}
    <div class="ma-nut">
      ${!k.chon && !k.choXoa ? `<button type="button" class="btn btn-sm" data-ma="chon" data-id="${id}">Dùng key này</button>` : ''}
      <button type="button" class="btn btn-sm btn-ghost" data-ma="kiem" data-id="${id}">Kiểm tra</button>
      ${k.choXoa ? '' : `<button type="button" class="btn btn-sm btn-ghost" data-ma="sua" data-id="${id}">Sửa</button>
      <button type="button" class="btn btn-sm btn-danger" data-ma="xoa" data-id="${id}">Xoá</button>`}
    </div>
  </div>`;
}

function maTheViec(v) {
  const [chu, mau] = MA_NHAN[v.trangThai] || [v.trangThai, 'info'];
  const id = escapeHtml(v.id);
  const phu = [maGio(v.tao), v.tiLe, `${v.giay} giây`, v.soAnh ? `${v.soAnh} ảnh` : '', v.tenKey ? `Key: ${v.tenKey}` : ''].filter(Boolean).join(' · ');
  const ket = v.nhom === 'dang_chay' && (v.ghiChu || v.trangThai === 'khong_ro');
  const mo = maUi.moChu.has(v.id);
  const gon = mo ? '' : ' ma-mot-dong';
  return `<div class="ma-viec-dong"><span class="badge ${mau}">${escapeHtml(chu)}</span>
    <button type="button" class="ma-chu" data-ma="chu" data-id="${id}" aria-expanded="${mo}" title="${mo ? 'Bấm để thu gọn' : 'Bấm để xem cả lời nhắc'}">${escapeHtml(v.loiNhac)}</button>
    <div class="ma-nut">
      ${v.media ? `<button type="button" class="btn btn-sm btn-primary" data-ma="xem" data-id="${id}">${maUi.moVideo.has(v.id) ? 'Đóng video' : 'Xem video'}</button>
      <button type="button" class="btn btn-sm" data-ma="mo" data-id="${id}">Mở thư mục</button>` : ''}
      ${v.trangThai === 'failed' ? (v.daTaoLai ? '<button type="button" class="btn btn-sm" disabled>Đã tạo lại</button>' : `<button type="button" class="btn btn-sm" data-ma="lai" data-id="${id}">Tạo lại (2 lượt)</button>`) : ''}
      ${ket ? `<button type="button" class="btn btn-sm btn-ghost" data-ma="bo" data-id="${id}">Bỏ theo dõi</button>` : ''}
    </div></div>
    ${mo ? `<div class="ma-phu">${escapeHtml(phu)}</div><div class="ma-loi-nhac">${escapeHtml(v.loiNhac)}</div>` : ''}
    ${v.loi ? `<div class="ma-loi${gon}">Lý do lỗi: ${escapeHtml(v.loi)}</div>` : ''}
    ${v.ghiChu ? `<div class="ma-ghi-chu${gon}">${escapeHtml(v.ghiChu)}</div>` : ''}
    ${v.matTep ? '<div class="ma-ghi-chu">Tệp video không còn ở chỗ cũ.</div>' : ''}
    ${v.media && maUi.moVideo.has(v.id) ? `<video class="ma-video" controls preload="metadata" src="/api/media?id=${encodeURIComponent(v.media)}"></video>` : ''}`;
}

// Chỉ vẽ lại thẻ nào đổi, để video đang xem không bị ngắt mỗi lượt cập nhật.
function maVeViec() {
  const hop = $('maDsViec');
  const loc = maUi.du.viec.filter((v) => maUi.loc === 'tat_ca' || v.nhom === maUi.loc);
  const hien = loc.slice(0, maUi.gioiHan);
  const cu = new Map([...hop.querySelectorAll(':scope > [data-viec]')].map((el) => [el.dataset.viec, el]));
  hop.querySelectorAll(':scope > :not([data-viec])').forEach((el) => el.remove());
  hien.forEach((v, i) => {
    let el = cu.get(v.id);
    const html = maTheViec(v);
    if (!el) { el = document.createElement('div'); el.className = 'ma-viec'; el.dataset.viec = v.id; }
    if (el.maHtml !== html) { el.innerHTML = html; el.maHtml = html; }
    cu.delete(v.id);
    if (hop.children[i] !== el) hop.insertBefore(el, hop.children[i] || null);
  });
  cu.forEach((el) => el.remove());
  if (!hien.length) hop.insertAdjacentHTML('beforeend', '<div class="ma-phu">Chưa có video nào ở mục này.</div>');
  if (loc.length > hien.length) hop.insertAdjacentHTML('beforeend', `<button type="button" class="btn btn-sm" data-ma="them">Xem thêm (${loc.length - hien.length})</button>`);
}

function maVe() {
  const du = maUi.du;
  $('maDemTatCa').textContent = du.dem.tatCa;
  $('maDemDangChay').textContent = du.dem.dangChay;
  $('maDemHoanTat').textContent = du.dem.hoanTat;
  $('maDemLoi').textContent = du.dem.loi;
  document.querySelectorAll('.ma-loc').forEach((b) => b.classList.toggle('active', b.dataset.loc === maUi.loc));
  const bao = du.thongBao ? `${maGio(du.thongBao.luc)}: ${du.thongBao.chu}` : '';
  $('maThongBao').textContent = bao;
  $('maThongBao').hidden = !bao;
  $('maBatDau').hidden = du.keys.length > 0;
  const ds = du.keys.length ? du.keys.map(maTheKey).join('') : '<div class="ma-phu" style="margin-bottom:10px;">Chưa có key nào. Dán key ở ô bên dưới.</div>';
  if ($('maDsKey').maHtml !== ds) { $('maDsKey').innerHTML = ds; $('maDsKey').maHtml = ds; }
  maVeViec();
  maUocTinh();
}

function maDatSua(k) {
  maUi.suaId = k ? k.id : '';
  $('maKeyTen').value = k ? k.ten : '';
  $('maKeyGiaTri').value = '';
  $('maKeyGiaTri').placeholder = k ? `Để trống để giữ key ${k.che}` : 'Dán API Key vào đây';
  $('maKeyTieuDe').textContent = k ? `Sửa key "${k.ten}"` : 'Thêm key mới';
  $('maBtnLuuKey').textContent = k ? 'Lưu thay đổi' : 'Thêm key';
  $('maBtnHuySua').hidden = !k;
}

function maDocAnh(tep) {
  return new Promise((ok, loi) => {
    if (tep.size > 8 * 1024 * 1024) return loi(new Error(`Ảnh ${tep.name} lớn hơn 8 MB`));
    const doc = new FileReader();
    doc.onload = () => ok({ mime_type: tep.type, filename: tep.name, data_base64: String(doc.result).split(',')[1] || '' });
    doc.onerror = () => loi(new Error(`Không đọc được ảnh ${tep.name}`));
    doc.readAsDataURL(tep);
  });
}

async function maBam(nut) {
  const viec = nut.dataset.ma;
  const id = nut.dataset.id;
  const k = maUi.du && maUi.du.keys.find((x) => x.id === id);
  const v = maUi.du && maUi.du.viec.find((x) => x.id === id);
  if (viec === 'them') { maUi.gioiHan += 50; return maVeViec(); }
  if (viec === 'chu') { if (!maUi.moChu.delete(id)) maUi.moChu.add(id); return maVeViec(); }
  if (viec === 'xem') { if (!maUi.moVideo.delete(id)) maUi.moVideo.add(id); return maVeViec(); }
  if (viec === 'sua' && k) { maDatSua(k); return $('maKeyTen').focus(); }
  if (viec === 'mo' && v) return api('/api/open-folder', { method: 'POST', body: JSON.stringify({ path: v.tep }) });
  if (viec === 'chon') { await maGoi('key/chon', { id }); return toast('Đã đổi key đang dùng'); }
  if (viec === 'kiem') { nut.textContent = 'Đang kiểm...'; return maGoi('key/kiem', { id }); }
  if (viec === 'xoa' && k) {
    const canh = k.dangDung
      ? `Key "${k.ten}" còn ${k.dangDung} việc đang chạy. Key sẽ được giữ tới khi các việc đó xong rồi mới xoá hẳn.`
      : `Xoá key "${k.ten}" (${k.che}) khỏi mục Muse API? Lịch sử video vẫn giữ nguyên.`;
    if (!(await appConfirm(canh, 'Xoá API Key', 'Xoá key'))) return null;
    if (maUi.suaId === id) maDatSua(null);
    const r = await maGoi('key/xoa', { id });
    return toast(r.giuLai ? `Đã đánh dấu xoá, giữ tới khi ${r.giuLai} việc xong` : 'Đã xoá key');
  }
  if (viec === 'lai') {
    // bấm đúp: việc mới có thể lỗi ngay và chen đúng vào chỗ con trỏ, lần bấm thứ hai sẽ rơi vào việc đó và trả thêm lượt
    const nay = Date.now();
    if (nay - maUi.lucLai < 1000) return null;
    maUi.lucLai = nay;
    const r = await maGoi('tao-lai', { id });
    if (r.trung) return toast('Việc này đã được tạo lại rồi, không gửi thêm');
    return toast(r.theoTiep ? 'KVAPI đã nhận việc này từ trước, theo dõi tiếp, không trừ thêm lượt' : 'Đã xếp việc tạo lại');
  }
  if (viec === 'bo') {
    if (!(await appConfirm('Ngừng theo dõi việc này và ghi là Lỗi? Nếu KVAPI đã nhận thì lượt vẫn bị trừ và clip sẽ không tự về.', 'Bỏ theo dõi', 'Bỏ theo dõi'))) return null;
    return maGoi('bo-theo-doi', { id });
  }
  return null;
}

$('tab-muse-api').addEventListener('click', async (e) => {
  const loc = e.target.closest('.ma-loc');
  if (loc) { maUi.loc = loc.dataset.loc; maUi.gioiHan = 20; if (maUi.du) maVe(); return; }
  const nut = e.target.closest('[data-ma]');
  if (!nut || nut.disabled) return;
  nut.disabled = true;
  try { await maBam(nut); } catch (err) { toast(err.message, 'err'); } finally { nut.disabled = false; }
});
$('maLoiNhac').addEventListener('input', maUocTinh);
$('maBtnHuySua').addEventListener('click', () => maDatSua(null));
$('maBtnLuuKey').addEventListener('click', async () => {
  const nut = $('maBtnLuuKey');
  nut.disabled = true;
  try {
    const r = await maGoi('key', { id: maUi.suaId, ten: $('maKeyTen').value, khoa: $('maKeyGiaTri').value });
    maDatSua(null);
    toast(r.giuKeyCu ? `Đã lưu key. ${r.giuKeyCu} việc đang chạy vẫn hỏi bằng key cũ tới khi xong` : 'Đã lưu key');
  } catch (e) { toast(e.message, 'err'); } finally { nut.disabled = false; }
});
$('maBtnTao').addEventListener('click', async () => {
  const nut = $('maBtnTao');
  const dong = maDongPrompt();
  if (!dong.length) return toast('Hãy gõ lời nhắc', 'err');
  nut.disabled = true;
  try {
    const tep = [...$('maAnh').files];
    if (tep.length > 5) throw new Error('Tối đa 5 ảnh tham chiếu');
    const anh = await Promise.all(tep.map(maDocAnh));
    // giữ nguyên mã lượt gửi khi lỗi mạng để bấm lại không tạo thêm việc
    maUi.maGui = maUi.maGui || crypto.randomUUID();
    const r = await maGoi('tao', { loiNhac: dong, tiLe: $('maTiLe').value, anh, maGui: maUi.maGui });
    maUi.maGui = '';
    $('maLoiNhac').value = '';
    $('maAnh').value = '';
    maUocTinh();
    toast(r.trung ? 'Lượt này đã được nhận trước đó' : `Đã nhận ${r.them} video (${r.luot} lượt)`);
  } catch (e) { toast(e.message, 'err'); } finally { nut.disabled = false; }
  return null;
});
$('maLoiNhac').addEventListener('input', () => { maUi.maGui = ''; });
setInterval(() => { if ($('tab-muse-api').classList.contains('active')) maTai(); }, 5000);

// ---------- F5 và Ctrl+R: máy chủ có mã mới thì nạp luôn, không phải tắt mở app ----------
let dangNapLai = false;
document.addEventListener('keydown', async (e) => {
  if (e.key !== 'F5' && !((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'r')) return;
  e.preventDefault();
  if (dangNapLai) return;
  dangNapLai = true;
  const r = await api('/api/nap_lai_ma', { method: 'POST', body: '{}' }).catch(() => null);
  if (r && r.mode === 'restart') {
    toast('Đang nạp bản mới...');
    for (let i = 0; i < 60; i++) {
      await new Promise((ok) => setTimeout(ok, 500));
      const s = await api('/api/status').catch(() => null);
      if (s && s.pid !== r.oldPid) break;
    }
  } else if (r && (r.giuBanCu || r.hoanNap)) {
    toast(r.giuBanCu ? 'Mã mới bị lỗi nên vẫn chạy bản cũ' : 'Đang gửi hoặc tải video, bấm F5 lại sau ít giây để nạp bản mới', 'err');
    await new Promise((ok) => setTimeout(ok, 2500));
  }
  location.reload();
});

// ---------- khởi động ----------
async function taiNgach(chon) {
  const r = await api('/api/presets');
  st.khung = r.khung;
  st.niches = r.niches;
  st.loiNgach = r.loiNgach;
  for (const [id, ds] of st.sua) { const n = st.niches.find((x) => x.id === id); if (!r.loiNgach && (!n || !Array.isArray(ds) || ds.length !== n.sceneSuggestions.length)) st.sua.delete(id); }
  for (const id of ['vsNiche', 'thNiche']) {
    const cu = $(id).value;
    $(id).innerHTML = tuyChon(st.niches);
    $(id).value = [chon, cu].find((x) => st.niches.some((n) => n.id === x)) || st.niches[0].id;
  }
  veNgachRieng();
  if (!$('vsAngle').options.length) {
    $('vsAngle').innerHTML = tuyChon(st.khung.cameraAngles);
    $('vsMove').innerHTML = tuyChon(st.khung.cameraMovements);
    $('vsLight').innerHTML = tuyChon(st.khung.lightingStyles);
    $('ngPhongCach').innerHTML = tuyChon(st.khung.phongCach);
    $('dsNhip').innerHTML = st.khung.nhip.map((n) => `<div class="mini-list-item"><strong>${escapeHtml(n.ten)}</strong>: ${escapeHtml(n.vaiTro)}</div>`).join('');
  }
  veCanhGoiY();
}
$('pageSub').textContent = TAB['cong-thuc'][1];
taiNgach().catch((e) => toast(e.message, 'err'));
api('/api/status').then((s) => {
  $('brandVer').textContent = s.phienBan;
  const mua = s.muaKey || {};
  document.querySelectorAll('.ma-mua').forEach((el) => { el.hidden = !mua.url; });
  if (!mua.url) return;
  document.querySelectorAll('.ma-mua-nut').forEach((a) => { a.href = mua.url; a.textContent = mua.nhan || 'Mua API Key'; a.title = mua.ghiChu || ''; });
  document.querySelectorAll('.ma-mua-chu').forEach((el) => { el.textContent = mua.ghiChu || ''; });
}).catch(() => {});
