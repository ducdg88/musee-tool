'use strict';
// Quét mọi tệp sẽ lên git: không có key, token, email, đường dẫn máy cá nhân, tệp dữ liệu. Chỉ in tên tệp và loại, không in giá trị.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const GOC = path.join(__dirname, '..');
const LUAT = {
  'key dạng sk-': /\bsk-(?!gia-)[A-Za-z0-9_-]{16,}/,
  'key Google': /AIza[0-9A-Za-z_-]{30,}/,
  'token GitHub': /\b(gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}/,
  'token Telegram': /\b\d{8,10}:[A-Za-z0-9_-]{30,}/,
  JWT: /\beyJ[A-Za-z0-9_-]{20,}\./,
  'khoá riêng': /-----BEGIN [A-Z ]*PRIVATE KEY/,
  email: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/,
  'thư mục người dùng': /[A-Z]:[\\/]+Users[\\/]+\w/i,
  'mã việc nội bộ': /\bNV-\d{2,}/,
};
const CAM_TEP = /(^|\/)(data|library|profiles|backups|node_modules)\/|\.(mp4|mov|log|tmp|bak|sqlite|pem|key|env|exe)$|cookie|account/i;
const CHO_PHEP = /@users\.noreply\.github\.com|noreply@anthropic\.com/g;
let tep = [];
try { tep = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: GOC, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean); } catch { /* tải bản ZIP hoặc chưa cài git */ }
if (!tep.length) {
  tep = fs.readdirSync(GOC, { recursive: true, withFileTypes: true }).filter((d) => d.isFile())
    .map((d) => path.relative(GOC, path.join(d.parentPath || d.path, d.name)).replace(/\\/g, '/'))
    .filter((f) => !/^(\.git|data|library|node_modules|dist|runtime)\//.test(f));
}
const loi = [];
for (const f of tep) {
  if (CAM_TEP.test(f)) loi.push(`${f}: loại tệp không được đưa lên`);
  if (f === 'tests/khong-lo.js') continue;
  const chu = fs.readFileSync(path.join(GOC, f), 'utf8').replace(CHO_PHEP, '');
  for (const [ten, mau] of Object.entries(LUAT)) if (mau.test(chu)) loi.push(`${f}: có ${ten}`);
}
if (!tep.length) loi.push('không đọc được danh sách tệp');
console.log(loi.length ? loi.join('\n') : `${tep.length} tệp, không thấy dữ liệu riêng`);
process.exitCode = loi.length ? 1 : 0;
