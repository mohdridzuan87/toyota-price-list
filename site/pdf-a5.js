// One-page A5 PORTRAIT (148 x 210 mm) price list in an apple.com-like style: white page, near-black type,
// soft grey rounded cards (model name only, no car pictures), hairline rules and one orange accent.
// The table uses one or two columns, whichever gives the larger text, and the rows are stretched so the
// tables run down to the bottom margin, using the whole page. Amounts are shown without "RM" (stated once at the top).
import { calc } from './calc.js';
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

const PW = 148;
const PH = 210;
const M = 5; // outer margin

export async function buildPdfA5(o) {
  const { jsPDF } = await loadJsPdf();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
  await drawA5(doc, o);
  doc.setProperties({ title: 'Toyota Price List ' + o.period + ' (A5)', author: o.card.name || '', subject: 'Toyota Malaysia price list' });
  return doc.output('blob');
}

/** Same A5 sheet as a picture (WhatsApp Catalogue image and previews). */
export async function buildImageA5(o, { widthPx = 2960 } = {}) {
  const doc = createCanvasDoc(PW, PH, widthPx / PW);
  await drawA5(doc, o);
  return doc.toBlob();
}

const titleCase = (s) => String(s).toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
const num = (n) => Math.round(n).toLocaleString('en-US'); // 241,880 (no RM; stated once at the top)
const noRM = (t) => String(t).replace(/RM\s?/g, '');

async function drawA5(doc, { data, card, period, updated }) {
  const s = data.settings;
  const dps = [s.dpPercent, 0];

  const font = (size, bold) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); };
  const T = (str, x, y, { size = 7, bold = false, color = INK, align = 'left' } = {}) => {
    font(size, bold);
    doc.setTextColor(...color);
    doc.text(String(str), x, y, { align, baseline: 'middle' });
  };
  const wrap = (str, w, size, bold = false) => { font(size, bold); return doc.splitTextToSize(String(str), w); };
  const width = (str, size, bold = false) => { font(size, bold); return doc.getTextWidth(String(str)); };

  // ---------- assets
  const [logo, avatar] = await Promise.all([urlToDataUrl('assets/toyota-logo.png'), avatarPng(card)]);
  const logos = (await Promise.all(['logo1', 'logo2', 'logo3'].map(async (key) => {
    if (!card[key] || !card[key].startsWith('data:image/')) return null;
    try {
      const im = await loadImg(card[key]);
      const h = 9;
      const w = Math.min(18, h * (im.width / im.height));
      return { src: card[key], w, h: w / (im.width / im.height) };
    } catch { return null; }
  }))).filter(Boolean);
  let qr = null;
  const wa = waLink(card.phone);
  if (wa) { try { qr = await qrMatrix(wa); } catch { qr = null; } }
  await doc.preload?.([logo, avatar, ...logos.map((l) => l.src)]);

  // ---------- header: logo + eyebrow + big headline
  let y = M;
  const lh = 10;
  const lw = lh * (268 / 172);
  doc.addImage(logo, 'PNG', PW - M - lw, y + 0.5, lw, lh);
  T('Toyota Price List', M, y + 1.8, { size: 7, bold: true, color: ACCENT });
  T(titleCase(period) + '.', M, y + 8.6, { size: 22, bold: true });
  T(updated.replace(/\s+/g, ' '), M, y + 14.6, { size: 5.6, color: MUTED });
  T('All amounts in RM.  ' + insuranceNote(s), M, y + 17.6, { size: 5.6, bold: true });
  y += 20.6;

  // ---------- name card, full width
  const hasCard = card.name || card.phone || card.company || card.address || logos.length || qr;
  if (hasCard) {
    const ch = 19;
    const cw = PW - 2 * M;
    doc.setFillColor(...CARD);
    doc.roundedRect(M, y, cw, ch, 3, 3, 'F');
    doc.addImage(avatar, 'PNG', M + 3, y + (ch - 13) / 2, 13, 13);
    const QR = qr ? ch - 3.4 : 0;
    const qrW = QR ? QR + 1.6 + 10 : 0;
    const logosW = logos.reduce((a, l) => a + l.w, 0) + Math.max(0, logos.length - 1) * 2;
    const x1 = M + 19.5;
    const textW = cw - 19.5 - 3 - (qrW ? qrW + 2 : 0) - (logosW ? logosW + 3 : 0);
    const lines = [];
    if (card.name) lines.push([card.name, 8.4, true, INK]);
    if (card.title) lines.push([card.title, 5.4, false, MUTED]);
    if (card.phone) lines.push([formatMyPhoneLocal(card.phone), 11, true, INK]);
    if (card.company) lines.push([wrap(card.company, textW, 5.2, true)[0], 5.2, true, MUTED]);
    if (card.address) wrap(card.address, textW, 4.6).slice(0, 2).forEach((ln) => lines.push([ln, 4.6, false, MUTED]));
    const lhs = lines.map(([, sz]) => sz * 0.42 + 0.5);
    let ly = y + (ch - lhs.reduce((a, b) => a + b, 0)) / 2;
    lines.forEach(([t, sz, b, c], i) => { T(t, x1, ly + lhs[i] / 2, { size: sz, bold: b, color: c }); ly += lhs[i]; });
    let rx = x1 + textW + 3;
    logos.forEach((l) => { doc.addImage(l.src, fmtOf(l.src), rx, y + (ch - l.h) / 2, l.w, l.h); rx += l.w + 2; });
    if (qr) {
      const qx = M + cw - 1.7 - QR;
      const qy = y + 1.7;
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
      T('Scan to', qx - 1.6, y + ch / 2 - 1.3, { size: 5, bold: true, color: MUTED, align: 'right' });
      T('WhatsApp', qx - 1.6, y + ch / 2 + 1.3, { size: 5, bold: true, color: MUTED, align: 'right' });
    }
    y += ch + 2;
  }
  const modelsTop = y;

  // ---------- footer measured first; the tables get every millimetre that is left
  const footW = PW - 2 * M;
  const docsText = `Required documents.  Individual: ${DOCS.individual.join(', ')}.  Company (SSM): ${DOCS.company.join(', ')}.`;
  const docsLines = wrap(docsText, footW, 4.6, true);
  const noteLines = notes(s).flatMap((n) => wrap(n, footW, 3.9));
  const DOC_LH = 1.9;
  const NOTE_LH = 1.55;
  const footH = 1 + docsLines.length * DOC_LH + 0.5 + noteLines.length * NOTE_LH;
  const modelsBottom = PH - M - footH;
  const avail = modelsBottom - modelsTop;

  // ---------- table content (amounts without RM)
  const HEADS = [['Model &', 'variant'], ['Body', 'price'], ['Rebate'], ['Est.', 'insurance'], [`D/P ${dps[0]}%`], [`${s.years} years`, `${dps[0]}% D/P`], [`${s.years} years`, `${dps[1]}% D/P`]];
  const cells = data.groups.map((g) => g.variants.map((v) => {
    const [a, b] = dps.map((p) => calc(v.body, v.insurance, { ...s, dpPercent: p }));
    const short = v.name.toUpperCase().startsWith(g.name.toUpperCase() + ' ') ? v.name.slice(g.name.length + 1) : v.name; // the card already says the model
    return { v, name: short, body: num(v.body), rebate: noRM(v.rebate.text) + (v.rebate.note ? '*' : ''), ins: num(v.insurance), dp: num(a.dp), m10: num(a.m90), m0: num(b.m90) };
  }));
  const all = cells.flat();
  // base sizes at scale k = 1 (pt)
  const FS = 5.6, NFS = FS * 1.22, MFS = NFS * 1.08, HFS = 4.6;
  const headW = (i) => Math.max(...HEADS[i].map((h) => width(h, HFS, true)));
  const need = [ // width needed by each amount column at k = 1
    null,
    Math.max(headW(1), ...all.map((c) => width(c.body, NFS, true))),
    null,
    Math.max(headW(3), ...all.map((c) => width(c.ins, NFS))),
    Math.max(headW(4), ...all.map((c) => width(c.dp, NFS))),
    Math.max(headW(5), ...all.map((c) => width(c.m10, MFS, true))),
    Math.max(headW(6), ...all.map((c) => width(c.m0, MFS, true))),
  ];
  const longestWord = (texts, size, bold) => Math.max(...texts.flatMap((t) => String(t).split(/\s+/)).map((w) => width(w, size, bold)));
  const needName = longestWord(all.map((c) => c.name), FS, true);
  const needNameFull = Math.max(...all.map((c) => width(c.name, FS, true)));
  const needRebate = Math.max(longestWord(all.map((c) => c.rebate), NFS, true), headW(2));

  const GAP = 3;
  const PADX = 2.4; // padding inside each amount column
  let oneLineNames = true; // variant names on one line if that still gives a good size; else they may wrap
  const grid = (k, ncols) => {
    const colW = (PW - 2 * M - GAP * (ncols - 1)) / ncols;
    const cw = need.map((n) => (n == null ? 0 : n * k + PADX));
    const rest = colW - cw.reduce((a, b) => a + b, 0) - 3.2; // 1.6 mm inner padding left and right
    const minName = (oneLineNames ? needNameFull : needName) * k + 1.6;
    const minReb = needRebate * k + 1.6;
    if (rest < minName + minReb) return null;
    const extraW = rest - minName - minReb;
    // the variant name gets room for one line first; the rebate column (which may wrap) gets what is left
    cw[0] = Math.min(needNameFull * k + 1.6, minName + extraW);
    cw[2] = minReb + (extraW - (cw[0] - minName));
    const cx = [1.6];
    cw.forEach((w, i) => cx.push(cx[i] + w));
    return { colW, cw, cx };
  };
  const HEAD_H = 5.4, BAR = 5, BLOCK_GAP = 1.4, PAD = 1.2;
  const rowInfo = (gi, k, G) => cells[gi].map((c) => {
    const n = Math.max(wrap(c.name, G.cw[0] - 1.2, FS * k, true).length, wrap(c.rebate, G.cw[2] - 1.2, NFS * k, true).length);
    return { c, n, h: 3.5 * k + (n - 1) * 2.4 * k };
  });
  const noteOf = (gi) => data.groups[gi].variants.find((v) => v.rebate.note)?.rebate.note;
  const noteLinesOf = (gi, k, G) => (noteOf(gi) ? wrap('* ' + noteOf(gi), G.colW - 3.2, 4.2 * k) : []);
  const noteH = (gi, k, G) => noteLinesOf(gi, k, G).length * 1.8 * k + (noteOf(gi) ? 0.6 * k : 0);
  const blockH = (gi, k, G) => BAR * k + rowInfo(gi, k, G).reduce((a, r) => a + r.h, 0) + noteH(gi, k, G) + PAD * k;

  // biggest scale that fits, trying one column and two columns
  const ids = data.groups.map((_, i) => i);
  const fit = (ncols) => {
    for (let k = 1.7; k >= 0.5; k -= 0.01) {
      const G = grid(k, ncols);
      if (!G) continue;
      const hs = ids.map((gi) => blockH(gi, k, G) + BLOCK_GAP);
      let split = [ids];
      let tallest = hs.reduce((a, b) => a + b, 0);
      if (ncols === 2) {
        tallest = Infinity;
        for (let i = 1; i < hs.length; i++) {
          const t = Math.max(hs.slice(0, i).reduce((a, b) => a + b, 0), hs.slice(i).reduce((a, b) => a + b, 0));
          if (t < tallest) { tallest = t; split = [ids.slice(0, i), ids.slice(i)]; }
        }
      }
      if (HEAD_H * k + tallest <= avail) return { k, G, split };
    }
    return null;
  };
  const best = () => { const one = fit(1); const two = fit(2); return !two || (one && one.k >= two.k) ? one : two; };
  let L = best();
  const oneLineK = L?.k ?? 0;
  oneLineNames = false;
  const wrapL = best();
  if (!L || (wrapL && wrapL.k > oneLineK * 1.12)) L = wrapL; else oneLineNames = true;
  const { k, G, split } = L;

  const drawColumn = (gis, x0) => {
    const { colW, cw, cx } = G;
    const hy = modelsTop;
    const headH = HEAD_H * k;
    HEADS.forEach((lines, i) => {
      const em = i >= 5;
      const right = i > 0;
      const px = right ? x0 + cx[i + 1] - 1.2 : x0 + cx[0];
      lines.forEach((ln, li) => T(ln, px, hy + headH / 2 + (li - (lines.length - 1) / 2) * 2 * k, { size: HFS * k, bold: true, color: em ? ACCENT : MUTED, align: right ? 'right' : 'left' }));
    });
    doc.setDrawColor(...INK);
    doc.setLineWidth(0.25);
    doc.line(x0, hy + headH, x0 + colW, hy + headH);

    // stretch: share the unused height across this column's rows, so it ends at the bottom margin
    const infos = gis.map((gi) => rowInfo(gi, k, G));
    const used = headH + gis.reduce((a, gi) => a + blockH(gi, k, G) + BLOCK_GAP, 0);
    const nRows = infos.reduce((a, r) => a + r.length, 0);
    const extra = Math.max(0, avail - used) / nRows;

    let by = hy + headH + BLOCK_GAP;
    gis.forEach((gi, j) => {
      const g = data.groups[gi];
      const rows = infos[j];
      const barH = BAR * k;
      const h = blockH(gi, k, G) + extra * rows.length;
      doc.setFillColor(...CARD);
      doc.roundedRect(x0, by, colW, h, 2.4, 2.4, 'F');
      T(titleCase(g.name), x0 + cx[0], by + barH / 2 + 0.3, { size: 7.6 * k, bold: true });
      let ry = by + barH;
      rows.forEach((r, ri) => {
        const { c } = r;
        const rh = r.h + extra;
        if (ri > 0) { doc.setDrawColor(...HAIR); doc.setLineWidth(0.12); doc.line(x0 + 1.6, ry, x0 + colW - 1.6, ry); }
        const mid = ry + rh / 2;
        const nl = wrap(c.name, cw[0] - 1.2, FS * k, true);
        nl.forEach((ln, li) => T(ln, x0 + cx[0], mid + (li - (nl.length - 1) / 2) * 2.3 * k, { size: FS * k, bold: true }));
        const put = (i, text, o = {}) => T(text, x0 + cx[i + 1] - 1.2, mid, { size: NFS * k, bold: true, align: 'right', ...o });
        put(1, c.body);
        const rl = wrap(c.rebate, cw[2] - 1.2, NFS * k, true);
        rl.forEach((ln, li) => T(ln, x0 + cx[3] - 1.2, mid + (li - (rl.length - 1) / 2) * 2.4 * k, { size: NFS * k, bold: true, align: 'right', color: c.v.rebate.type === 'none' ? FAINT : INK }));
        put(3, c.ins, { bold: false });
        put(4, c.dp, { bold: false });
        put(5, c.m10, { size: MFS * k, color: ACCENT });
        put(6, c.m0, { size: MFS * k });
        ry += rh;
      });
      noteLinesOf(gi, k, G).forEach((ln, li) => T(ln, x0 + cx[0], ry + 1.2 * k + li * 1.8 * k, { size: 4.2 * k, color: MUTED }));
      by += h + BLOCK_GAP;
    });
  };
  split.forEach((gis, i) => drawColumn(gis, M + i * (G.colW + GAP)));

  // ---------- footer
  let fy = modelsBottom + 1;
  docsLines.forEach((ln) => { T(ln, M, fy + DOC_LH / 2, { size: 4.6, bold: true }); fy += DOC_LH; });
  fy += 0.5;
  noteLines.forEach((ln) => { T(ln, M, fy + NOTE_LH / 2, { size: 3.9, color: MUTED }); fy += NOTE_LH; });
}
