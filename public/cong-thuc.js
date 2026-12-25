'use strict';
// Công thức dùng chung cho giao diện và bài kiểm: 1 ngách = 6 nhịp cảnh, mỗi cảnh = 1 hành động + góc + chuyển động + ánh sáng.
(function (goc, tao) {
  if (typeof module === 'object' && module.exports) module.exports = tao();
  else goc.CongThuc = tao();
}(typeof self !== 'undefined' ? self : this, () => {
  const TRUONG_CANH = ['start', 'action', 'contact', 'direction', 'environment', 'ending'];
  const O_TRONG = ['chuThe', 'boiCanh', 'hanhDong', 'chiTiet', 'caoTrao'];
  const gon = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const hoaDau = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  const timMa = (ds, id) => (ds || []).find((x) => x.id === id);

  // Điền 5 câu trả lời của người dùng vào khung 6 nhịp.
  function sinhCanh(khung, traLoi) {
    const thieu = O_TRONG.filter((k) => !gon(traLoi[k]));
    if (thieu.length) throw Object.assign(new Error('Hãy điền đủ 5 ô của công thức'), { thieu });
    const dien = (mau) => hoaDau(mau.replace(/\{(\w+)\}/g, (_, k) => gon(traLoi[k]).replace(/[.\s]+$/, '')));
    return khung.nhip.map((n) => {
      const c = { title: n.ten, angle: n.angle, move: n.move, light: n.light };
      for (const t of TRUONG_CANH) c[t] = dien(n[t]);
      return c;
    });
  }

  // Ghép một cảnh thành một lời nhắc nằm trên một dòng (mục Muse API: mỗi dòng là một video).
  function ghepPrompt(canh, khung, styleRule, tiLe) {
    const goc = timMa(khung.cameraAngles, canh.angle);
    const may = timMa(khung.cameraMovements, canh.move);
    const sang = timMa(khung.lightingStyles, canh.light);
    const cham = (s) => { const x = gon(s).replace(/[.\s]+$/, ''); return x ? `${x}.` : ''; };
    const cau = (s) => hoaDau(cham(s));
    return [
      tiLe === '9:16' ? 'VERTICAL 9:16, about 10 s, single continuous shot.' : 'HORIZONTAL 16:9, about 10 s, single continuous shot.',
      cau(canh.start), cau(canh.action), cau(canh.contact), cau(canh.direction), cau(canh.environment),
      gon(canh.ending) ? `Ending state: ${cham(canh.ending)}` : '',
      goc ? `Camera angle: ${cham(goc.prompt)}` : '',
      may ? `Camera movement: ${cham(may.prompt)}` : '',
      sang ? `Lighting: ${cham(sang.prompt)}` : '',
      gon(styleRule),
    ].filter(Boolean).join(' ');
  }

  function ghepThumbnail(khung, { ngach, chuThe, diemNhan }) {
    return khung.thumbnailFormulas.map((f) => ({
      ...f,
      prompt: `YouTube thumbnail 16:9 (1280x720), zero text, no words, no logo, no watermark. Theme: ${gon(ngach)}. Subject: ${gon(chuThe)}. Decisive moment: ${gon(diemNhan)}. Composition: ${f.composition}. Color and lighting: ${f.colorTone}. Ultra-sharp photorealistic detail, crisp focal separation.`,
    }));
  }

  return { TRUONG_CANH, O_TRONG, sinhCanh, ghepPrompt, ghepThumbnail };
}));
