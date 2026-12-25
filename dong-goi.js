'use strict';
// npm run goi: tạo dist/MUSEE-TOOL-<phiên bản>-windows.zip kèm sẵn Node.js, người nhận giải nén là chạy.
// Chỉ lấy tệp đã commit, nên dữ liệu riêng trong data/ hay library/ không bao giờ vào gói.
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const GOC = __dirname;
const { version } = require('./package.json');
const BO = /^(tests\/|docs\/|dong-goi\.js$|\.git|ARCHITECTURE\.md$|README\.md$)/; // người nhận gói đã có huong-dan.txt
const git = (...a) => execFileSync('git', a, { cwd: GOC, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
const bam = (b) => crypto.createHash('sha256').update(b).digest('hex');
const crlf = (s) => s.replace(/\r?\n/g, '\r\n');
(async () => {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Hãy đóng gói trên Windows 64 bit');
  if (git('status', '--porcelain').toString().trim()) throw new Error('Còn thay đổi chưa commit, hãy commit trước khi đóng gói');
  // chỉ kèm node.exe đúng bản chính thức: đối chiếu mã băm công bố ở nodejs.org
  const node = fs.readFileSync(process.execPath);
  const so = await fetch(`https://nodejs.org/dist/${process.version}/SHASUMS256.txt`, { signal: AbortSignal.timeout(30000) });
  if (!so.ok) throw new Error(`nodejs.org trả ${so.status}`);
  if (!(await so.text()).split('\n').includes(`${bam(node)}  win-x64/node.exe`)) throw new Error('node.exe trên máy không khớp bản chính thức');
  const giayPhep = await fetch(`https://raw.githubusercontent.com/nodejs/node/${process.version}/LICENSE`, { signal: AbortSignal.timeout(30000) });
  if (!giayPhep.ok) throw new Error(`Không tải được giấy phép Node.js (${giayPhep.status})`);

  const dist = path.join(GOC, 'dist');
  const nha = path.join(dist, 'MUSEE-TOOL');
  fs.rmSync(nha, { recursive: true, force: true });
  const ghi = (ten, nd) => { const t = path.join(nha, ten); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.writeFileSync(t, nd); };
  for (const f of git('ls-files').toString().split('\n').filter((x) => x && !BO.test(x))) {
    const nd = git('show', `HEAD:${f}`);
    if (f === 'chay.cmd') ghi('MO MUSEE TOOL.cmd', crlf(nd.toString()));
    else if (f === 'huong-dan.txt') ghi('HUONG DAN - GUIDE.txt', `\uFEFF${crlf(nd.toString())}`);
    else ghi(f, nd);
  }
  ghi('runtime/node.exe', node);
  ghi('runtime/LICENSE-nodejs.txt', await giayPhep.text());
  const zip = `MUSEE-TOOL-${version}-windows.zip`;
  fs.rmSync(path.join(dist, zip), { force: true });
  execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-c', '-f', zip, 'MUSEE-TOOL'], { cwd: dist, windowsHide: true });
  fs.rmSync(nha, { recursive: true, force: true });
  const b = fs.readFileSync(path.join(dist, zip));
  console.log(`${path.join(dist, zip)}\n${(b.length / 1048576).toFixed(1)} MB, sha256 ${bam(b)}`);
})().catch((e) => { console.error(`Không đóng gói được: ${e.message}`); process.exitCode = 1; });
