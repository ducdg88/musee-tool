'use strict';
const assert = require('assert');
const CT = require('../public/cong-thuc');
const khung = require('../cong-thuc/khung.json');
const { niches } = require('../cong-thuc/ngach-mau.json');
const co = (ds, id) => ds.some((x) => x.id === id);

assert.deepStrictEqual(niches.map((n) => n.id), ['thien-nhien', 'bi-an', 'thu-cong'], 'đúng ba ngách mẫu');
const kiemCanh = (c, noi) => {
  assert(co(khung.cameraAngles, c.angle) && co(khung.cameraMovements, c.move) && co(khung.lightingStyles, c.light), `${noi}: mã góc, máy, sáng phải có thật`);
  for (const t of CT.TRUONG_CANH) assert(c[t] && !/[{}]/.test(c[t]), `${noi}: thiếu ${t}`);
};
for (const n of niches) {
  assert.strictEqual(n.sceneSuggestions.length, 6, `${n.id} đủ 6 nhịp`);
  assert(co(khung.phongCach, n.phongCach), `${n.id} có phong cách`);
  n.sceneSuggestions.forEach((c, i) => {
    kiemCanh(c, `${n.id} cảnh ${i + 1}`);
    const p = CT.ghepPrompt(c, khung, n.styleRule, '16:9');
    assert(!/[\r\n]/.test(p) && !/\.\./.test(p) && p.length < 2000, `${n.id} cảnh ${i + 1}: lời nhắc một dòng, không dấu chấm đôi`);
  });
}
const traLoi = { chuThe: 'a young barista', boiCanh: 'a small coffee shop at dawn.', hanhDong: 'pours hot water\nover coffee', chiTiet: 'coffee drops', caoTrao: 'steam bursts upward' };
const canh = CT.sinhCanh(khung, traLoi);
assert.strictEqual(canh.length, 6);
canh.forEach((c, i) => kiemCanh(c, `ngách mới cảnh ${i + 1}`));
assert.strictEqual(canh[3].action, 'A young barista pours hot water over coffee');
assert(CT.ghepPrompt(canh[4], khung, 'x', '9:16').startsWith('VERTICAL 9:16'));
assert.throws(() => CT.sinhCanh(khung, { ...traLoi, caoTrao: ' ' }), /5 ô/);
assert.strictEqual(new Set(CT.ghepThumbnail(khung, { ngach: 'a', chuThe: 'b', diemNhan: 'c' }).map((t) => t.prompt)).size, 3);
console.log('3 ngách mẫu, 18 cảnh, khung tự xây và thumbnail đều đúng');
