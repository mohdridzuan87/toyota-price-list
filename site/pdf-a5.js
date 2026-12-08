// One-page A5 landscape (210 x 148 mm) price list in an apple.com-like style: white page, near-black type,
// soft grey rounded cards, hairline rules and one orange accent. The tables are scaled AND stretched so the
// two columns always run down to the bottom margin, using the whole page.
import { calc, rm } from './calc.js';
import { notes, insuranceNote, DOCS } from './notes.js';
import { createCanvasDoc } from './canvasdoc.js';
import { formatMyPhoneLocal } from './phone.js';
import { waLink, qrMatrix } from './qr.js';
import { loadJsPdf, urlToDataUrl, loadImg, fmtOf, avatarPng } from './pdf.js';

const INK = [29, 29, 31]; // #1d1d1f
const MUTED = [110, 110, 115]; // #6e6e73
const FAINT = [161, 161, 166];
const CARD = [245, 245, 247]; // #f5f5f7
const HAIR = [210, 210, 215]; // #d2d2d7
const ACCENT = [191, 72, 0]; // apple.com orange text (#bf4800)
const WHITE = [255, 255, 255];

const PW = 210;
const PH = 148;
const M = 4; // outer margin (printers print to ~4 mm)

export async function buildPdfA5(o) {
  const { jsPDF } = await loadJsPdf();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a5' });
  await drawA5(doc, o);
  doc.setProperties({ title: 'Toyota Price List ' + o.period + ' (A5)', author: o.card.name || '', subject: 'Toyota Malaysia price list' });
  return doc.output('blob');
}

/** Same A5 sheet as a picture (used for previews and checks). */
export async function buildImageA5(o, { widthPx = 2480 } = {}) {
  const doc = createCanvasDoc(PW, PH, widthPx / PW);
  await drawA5(doc, o);
  return doc.toBlob();
}

const titleCase = (s) => String(s).toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

async function drawA5(doc, { data, card, period, updated }) {
  const s = data.settings;
  const dps = [s.dpPercent, 0];

  const T = (str, x, y, { size = 7, bold = false, color = INK, align = 'left', charSpace = 0 } = {}) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(...color);
    doc.text(String(str), x, y, { align, baseline: 'middle', charSpace });
  };
  const wrap = (str, w, size, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    return doc.splitTextToSize(String(str), w);
  };

  // ---------- assets
  const [logo, avatar, ...cars] = await Promise.all([
    urlToDataUrl('assets/toyota-logo.png'),
    avatarPng(card),
    ...data.groups.map((g) => urlToDataUrl('assets/cars/' + g.image).catch(() => null)),
  ]);
  const carDims = await Promise.all(cars.map((c) => (c ? loadImg(c).then((i) => ({ w: i.width, h: i.height })) : null)));
  const logos = (await Promise.all(['logo1', 'logo2', 'logo3'].map(async (key) => {
    if (!card[key] || !card[key].startsWith('data:image/')) return null;
    try {
      const im = await loadImg(card[key]);
      const h = 7;
      const w = Math.min(16, h * (im.width / im.height));
      return { src: card[key], w, h: w / (im.width / im.height) };
    } catch { return null; }
  }))).filter(Boolean);
  let qr = null;
  const wa = waLink(card.phone);
  if (wa) { try { qr = await qrMatrix(wa); } catch { qr = null; } }
  await doc.preload?.([logo, avatar, ...cars, ...logos.map((l) => l.src)]);

  // ---------- header: logo + eyebrow + big headline (left), name card (right)
  const HDR = 17;
  const lh = 8.5;
  doc.addImage(logo, 'PNG', M, M + 0.6, lh * (268 / 172), lh);
  const tx = M + lh * (268 / 172) + 3.5;
  T('Toyota Price List', tx, M + 1.6, { size: 6.4, bold: true, color: ACCENT });
  T(titleCase(period) + '.', tx, M + 7.4, { size: 19, bold: true });
  T(updated.replace(/\s+/g, ' '), tx, M + 12.6, { size: 5.4, color: MUTED });
  T(insuranceNote(s), tx, M + 15.4, { size: 5.4, bold: true, color: INK });

  const hasCard = card.name || card.phone || card.company || card.address || logos.length || qr;
  if (hasCard) {
    const ch = HDR - 0.4;
    const QR = qr ? ch - 3 : 0;
    const logosW = logos.reduce((a, l) => a + l.w, 0) + Math.max(0, logos.length - 1) * 2;
    const textW = 46;
    const cw = 3 + 11 + 3 + textW + (logosW ? logosW + 3 : 0) + (QR ? QR + 2 + 9 : 0) + 3;
    const cx0 = PW - M - cw;
    doc.setFillColor(...CARD);
    doc.roundedRect(cx0, M, cw, ch, 3, 3, 'F');
    doc.addImage(avatar, 'PNG', cx0 + 3, M + (ch - 11) / 2, 11, 11);
    const x1 = cx0 + 17;
    const lines = [];
    if (card.name) lines.push([card.name, 7.6, true, INK]);
    if (card.title) lines.push([card.title, 5, false, MUTED]);
    if (card.phone) lines.push([formatMyPhoneLocal(card.phone), 9.4, true, INK]);
    if (card.company) lines.push([wrap(card.company, textW, 4.8, true)[0], 4.8, true, MUTED]);
    if (card.address) wrap(card.address, textW, 4.4).slice(0, 2).forEach((ln) => lines.push([ln, 4.4, false, MUTED]));
    const lhs = lines.map(([, sz]) => sz * 0.42 + 0.6);
    let ly = M + (ch - lhs.reduce((a, b) => a + b, 0)) / 2;
    lines.forEach(([t, sz, b, c], i) => { T(t, x1, ly + lhs[i] / 2, { size: sz, bold: b, color: c }); ly += lhs[i]; });
    let rx = x1 + textW + 3;
    logos.forEach((l) => { doc.addImage(l.src, fmtOf(l.src), rx, M + (ch - l.h) / 2, l.w, l.h); rx += l.w + 2; });
    if (qr) {
      const qx = cx0 + cw - 3 - QR;
      const qy = M + 1.5;
      doc.setFillColor(...WHITE);
      doc.roundedRect(qx, qy, QR, QR, 1, 1, 'F');
      const quiet = 1.6;
      const u = QR / (qr.n + quiet * 2);
      doc.setFillColor(0, 0, 0);
      for (let r = 0; r < qr.n; r++) {
        let c = 0;
        while (c < qr.n) {
          if (!qr.isDark(r, c)) { c++; continue; }
          let run = 1;
          while (c + run < qr.n && qr.isDark(r, c + run)) run++;
          doc.rect(qx + (c + quiet) * u, qy + (r + quiet) * u, run * u + 0.02, u + 0.02, 'F');
          c += run;
        }
      }
      T('Scan to', qx - 1.5, M + ch / 2 - 1.2, { size: 4.6, bold: true, color: MUTED, align: 'right' });
      T('WhatsApp', qx - 1.5, M + ch / 2 + 1.2, { size: 4.6, bold: true, color: MUTED, align: 'right' });
    }
  }
  const modelsTop = M + HDR + 1.6;

  // ---------- footer measured first; the tables get every millimetre that is left
  const footW = PW - 2 * M;
  const docsText = `Required documents.  Individual: ${DOCS.individual.join(', ')}.  Company (SSM): ${DOCS.company.join(', ')}.`;
  const docsLines = wrap(docsText, footW, 4.6, true);
  const noteLines = notes(s).flatMap((n) => wrap(n, footW, 3.9));
  const DOC_LH = 1.9;
  const NOTE_LH = 1.55;
  const footH = 0.9 + docsLines.length * DOC_LH + 0.5 + noteLines.length * NOTE_LH;
  const modelsBottom = PH - M - footH;
  const avail = modelsBottom - modelsTop;

  // ---------- grid
  const GAP = 3;
  const colW = (PW - 2 * M - GAP) / 2;
  const frac = [0.2, 0.125, 0.125, 0.105, 0.105, 0.135, 0.135];
  const sum = frac.reduce((a, b) => a + b, 0);
  const cw = frac.map((f) => (f / sum) * colW);
  const cx = [0];
  cw.forEach((w, i) => cx.push(cx[i] + w));
  const HEADS = [['Model &', 'variant'], ['Body', 'price'], ['Rebate'], ['Est.', 'insurance'], [`D/P ${dps[0]}%`], [`${s.years} years`, `${dps[0]}% D/P`], [`${s.years} years`, `${dps[1]}% D/P`]];

  const HEAD_H = 5.2, BAR = 4.6, BLOCK_GAP = 1.4, PAD = 1.2;
  const rowInfo = (g, k) => g.variants.map((v) => {
    const fs = 5.4 * k;
    const nfs = fs * 1.22;
    const n = Math.max(wrap(v.name, cw[0] - 1.6, fs, true).length, wrap(v.rebate.text + (v.rebate.note ? '*' : ''), cw[2] - 1.4, nfs, true).length);
    return { v, n, h: 3.4 * k + (n - 1) * 2.4 * k };
  });
  const noteH = (g, k) => (g.variants.some((v) => v.rebate.note) ? 2.2 * k : 0);
  const blockH = (g, k) => BAR * k + rowInfo(g, k).reduce((a, r) => a + r.h, 0) + noteH(g, k) + PAD * k;

  let k = 1.8;
  let split = 1;
  for (; k >= 0.5; k -= 0.01) {
    const hs = data.groups.map((g) => blockH(g, k) + BLOCK_GAP);
    let best = { i: 1, max: Infinity };
    for (let i = 1; i < hs.length; i++) {
      const l = hs.slice(0, i).reduce((a, b) => a + b, 0);
      const r = hs.slice(i).reduce((a, b) => a + b, 0);
      if (Math.max(l, r) < best.max) best = { i, max: Math.max(l, r) };
    }
    split = best.i;
    if (HEAD_H * k + best.max - BLOCK_GAP <= avail) break;
  }
  const cols = [data.groups.slice(0, split), data.groups.slice(split)].map((gs, ci) => ({ gs, offset: ci ? split : 0 }));

  const drawColumn = ({ gs, offset }, x0) => {
    // column header, once per column
    const hy = modelsTop;
    const headH = HEAD_H * k;
    HEADS.forEach((lines, i) => {
      const em = i >= 5;
      const right = i > 0;
      const px = right ? x0 + cx[i + 1] - 1.1 : x0 + 1.6;
      lines.forEach((ln, li) => T(ln, px, hy + headH / 2 + (li - (lines.length - 1) / 2) * 1.9 * k, { size: 4.5 * k, bold: true, color: em ? ACCENT : MUTED, align: right ? 'right' : 'left' }));
    });
    doc.setDrawColor(...INK);
    doc.setLineWidth(0.25);
    doc.line(x0, hy + headH, x0 + colW, hy + headH);

    // stretch: share the unused height of this column across its rows, so the column ends at the bottom margin
    const infos = gs.map((g) => rowInfo(g, k));
    const used = headH + gs.reduce((a, g) => a + blockH(g, k), 0) + BLOCK_GAP * gs.length;
    const nRows = infos.reduce((a, r) => a + r.length, 0);
    const extra = Math.max(0, avail - used) / nRows;

    let y = hy + headH + BLOCK_GAP;
    gs.forEach((g, j) => {
      const gi = offset + j;
      const rows = infos[j];
      const barH = BAR * k;
      const h = blockH(g, k) + extra * rows.length;
      doc.setFillColor(...CARD);
      doc.roundedRect(x0, y, colW, h, 2.2, 2.2, 'F');
      // model title row: car chip + name
      let nx = x0 + 1.6;
      if (cars[gi]) {
        const ih = barH - 1;
        const iw = Math.min(ih * (carDims[gi].w / carDims[gi].h), 12 * k);
        doc.setFillColor(...WHITE);
        doc.roundedRect(x0 + 1.2, y + 0.6, iw + 1.2, ih, 0.9, 0.9, 'F');
        doc.addImage(cars[gi], fmtOf(cars[gi]), x0 + 1.8, y + 0.8, iw, ih - 0.4);
        nx = x0 + iw + 4.2;
      }
      T(titleCase(g.name), nx, y + barH / 2 + 0.3, { size: 7 * k, bold: true });
      let ry = y + barH;
      const fs = 5.4 * k;
      const nfs = fs * 1.22;
      rows.forEach((r, ri) => {
        const v = r.v;
        const rh = r.h + extra;
        if (ri > 0) { doc.setDrawColor(...HAIR); doc.setLineWidth(0.12); doc.line(x0 + 1.6, ry, x0 + colW - 1.6, ry); }
        const mid = ry + rh / 2;
        const nl = wrap(v.name, cw[0] - 1.6, fs, true);
        nl.forEach((ln, li) => T(ln, x0 + 1.6, mid + (li - (nl.length - 1) / 2) * 2.2 * k, { size: fs, bold: true }));
        const num = (i, text, o = {}) => T(text, x0 + cx[i + 1] - 1.1, mid, { size: nfs, bold: true, align: 'right', ...o });
        num(1, rm(v.body));
        const rl = wrap(v.rebate.text + (v.rebate.note ? '*' : ''), cw[2] - 1.4, nfs, true);
        rl.forEach((ln, li) => T(ln, x0 + cx[3] - 1.1, mid + (li - (rl.length - 1) / 2) * 2.4 * k, { size: nfs, bold: true, align: 'right', color: v.rebate.type === 'none' ? FAINT : INK }));
        num(3, rm(v.insurance), { bold: false });
        dps.forEach((p, set) => {
          const c = calc(v.body, v.insurance, { ...s, dpPercent: p });
          if (p > 0) num(4, rm(c.dp), { bold: false });
          num(set === 0 ? 5 : 6, rm(c.m90), { size: nfs * 1.08, color: set === 0 ? ACCENT : INK });
        });
        ry += rh;
      });
      const note = g.variants.find((v) => v.rebate.note)?.rebate.note;
      if (note) T('* ' + note, x0 + 1.6, ry + 1.1 * k, { size: 4 * k, color: MUTED });
      y += h + BLOCK_GAP;
    });
  };
  drawColumn(cols[0], M);
  drawColumn(cols[1], M + colW + GAP);

  // ---------- footer
  let fy = modelsBottom + 0.9;
  docsLines.forEach((ln) => { T(ln, M, fy + DOC_LH / 2, { size: 4.6, bold: true }); fy += DOC_LH; });
  fy += 0.5;
  noteLines.forEach((ln) => { T(ln, M, fy + NOTE_LH / 2, { size: 3.9, color: MUTED }); fy += NOTE_LH; });
}
