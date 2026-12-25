'use strict';
// Chạy mọi bài kiểm cùng lúc, mỗi bài một tiến trình. Không gọi máy chủ API thật.
const { spawn } = require('child_process');
const path = require('path');
const bai = ['cong-thuc.js', 'may-chu.js', 'khong-lo.js', 'tra-luot-mot-lan.js'];
Promise.all(bai.map((b) => new Promise((ok) => {
  const p = spawn(process.execPath, [path.join(__dirname, b)], { windowsHide: true });
  let ra = '';
  p.stdout.on('data', (d) => { ra += d; });
  p.stderr.on('data', (d) => { ra += d; });
  p.on('close', (ma) => { console.log(`== ${b}: ${ma ? 'HỎNG' : 'ĐẠT'}\n${ra.trimEnd()}`); ok(ma); });
}))).then((kq) => { process.exitCode = kq.some(Boolean) ? 1 : 0; });
