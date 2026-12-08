// Builds the one-page A4 landscape price list as a real (vector) PDF, in the browser,
// so every sales advisor gets their OWN name card on it. Uses the vendored jsPDF (MIT).
import { calc, rm } from './calc.js';
import { notes, insuranceNote, DOCS } from './notes.js';
import { createCanvasDoc } from './canvasdoc.js';
import { formatMyPhoneLocal } from './phone.js';
import { waLink, qrMatrix } from './qr.js';

let libPromise;
export function loadJsPdf() {
  if (window.jspdf) return Promise.resolve(window.jspdf);
  libPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'vendor/jspdf.umd.min.js';
    s.onload = () => resolve(window.jspdf);
    s.onerror = () => reject(new Error('PDF library failed to load'));
    document.head.appendChild(s);
  });
  return libPromise;
}

const blobToDataUrl = (blob) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
export async function urlToDataUrl(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('image ' + url);
  return blobToDataUrl(await r.blob());
}
export const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
export const fmtOf = (u) => (u.startsWith('data:image/png') ? 'PNG' : 'JPEG');
const initials = (n) => String(n || '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || '?';

export async function avatarPng(card) {
  const S = 300;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const x = cv.getContext('2d');
  x.beginPath();
  x.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2);
  x.clip();
  if (card.photo) {
    x.drawImage(await loadImg(card.photo), 0, 0, S, S);
  } else {
    x.fillStyle = '#15171a';
    x.fillRect(0, 0, S, S);
    x.fillStyle = '#fff';
    x.font = '700 120px Arial, Helvetica, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(initials(card.name), S / 2, S / 2 + 6);
  }
  return cv.toDataURL('image/png');
}

const INK = [21, 23, 26];
const RED = [195, 8, 26];
const MUTED = [93, 99, 107];
const FAINT = [154, 160, 167];
const LINE = [227, 229, 232];
const ZEBRA = [241, 242, 244];
const HEAD = [245, 246, 247];

/**
 * @param {{data:object, card:object, period:string, updated:string}} o
 * @returns {Promise<Blob>} a one-page A4 landscape vector PDF
 */
export async function buildPdf(o) {
  const { jsPDF } = await loadJsPdf();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  await drawSheet(doc, o);
  doc.setProperties({ title: 'Toyota Price List ' + o.period, author: o.card.name || '', subject: 'Toyota Malaysia price list' });
  return doc.output('blob');
}

/**
 * The same sheet as one high-resolution picture (4200 x 2970 px) for the WhatsApp Catalogue, so it stays
 * sharp when the customer zooms in. PNG, or JPEG 95% if the PNG would exceed ~4.8 MB.
 * @returns {Promise<Blob>}
 */
export async function buildImage(o, { widthPx = 4200 } = {}) {
  const doc = createCanvasDoc(297, 210, widthPx / 297);
  await drawSheet(doc, o);
  return doc.toBlob();
}

async function drawSheet(doc, { data, card, period, updated }) {
  const PW = 297;
  const PH = 210;
  const M = 4; // outer margin (was 6 mm); 4 mm is inside what office printers can print
  const GAP = 3; // gap between the two columns of models (was 4)
  const BAR = 4.2, HEAD_H = 5.0, BLOCK_GAP = 1.1; // model bar, column-header row, gap between model blocks (were 4.6 / 5.6 / 1.6), all x k
  const DOC_LH = 2.4, DOC_GAP = 1.1, NOTE_LH = 1.95; // footer line heights (were 2.5 / 1.6 / 2.05)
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

  // extra images (company logo etc.): drawn at the right end of the name card, 11 mm tall, up to 30 mm wide each
  const logos = (await Promise.all(['logo1', 'logo2', 'logo3'].map(async (key) => {
    if (!card[key] || !card[key].startsWith('data:image/')) return null;
    try {
      const im = await loadImg(card[key]);
      const h = 11;
      const w = Math.min(30, h * (im.width / im.height));
      return { src: card[key], w, h: w / (im.width / im.height) };
    } catch { return null; }
  }))).filter(Boolean);
  const logosW = logos.reduce((a, l) => a + l.w, 0) + Math.max(0, logos.length - 1) * 4;

  // WhatsApp QR code from the phone number. Profile picture is 11 mm; the QR was 1.3x that (14.3 mm) and is now 30% bigger again (18.6 mm)
  let qr = null;
  const wa = waLink(card.phone);
  if (wa) { try { qr = await qrMatrix(wa); } catch { qr = null; } }
  const QR = 11 * 1.3 * 1.3;
  const qrBlockW = qr ? QR + 2 + 14 : 0; // the code + gap + the "SCAN TO WHATSAPP" caption
  const rightW = (logosW ? logosW + 4 : 0) + (qrBlockW ? qrBlockW + 4 : 0);

  await doc.preload?.([logo, avatar, ...cars, ...logos.map((l) => l.src)]); // only the canvas drawer needs this

  // ---------- header
  let y = M;
  doc.addImage(logo, 'PNG', M, y, 12 * (268 / 172), 12);
  const tx = M + 12 * (268 / 172) + 5;
  T('PRICE LIST', tx, y + 1.8, { size: 6.5, bold: true, color: MUTED, charSpace: 0.8 });
  T(period, tx, y + 7.6, { size: 24, bold: true });
  T(updated, tx, y + 12.2, { size: 6.5, color: MUTED });
  // note for the customer: monthly figures exclude insurance
  doc.setFillColor(255, 244, 214);
  doc.setDrawColor(240, 207, 115);
  doc.setLineWidth(0.3);
  doc.roundedRect(PW - M - 112, y + 2.2, 112, 8.4, 1.8, 1.8, 'FD');
  T(insuranceNote(s), PW - M - 56, y + 6.4, { size: 7.4, bold: true, color: [90, 61, 0], align: 'center' });
  y += 13.6;
  doc.setFillColor(...RED);
  doc.rect(M, y, PW - 2 * M, 0.9, 'F');
  y += 1.7;

  // ---------- name card (skipped when nothing is filled in)
  const hasCard = card.name || card.phone || card.company || card.address || logos.length || qr;
  if (hasCard) {
    const h = qr ? 20.4 : 15;
    const o = (h - 15) / 2; // centre the text block when the card is taller
    doc.setDrawColor(...INK);
    doc.setLineWidth(0.35);
    doc.roundedRect(M, y, PW - 2 * M, h, 1.8, 1.8, 'S');
    doc.addImage(avatar, 'PNG', M + 3, y + 2 + o, 11, 11);
    doc.setDrawColor(...RED);
    doc.setLineWidth(0.5);
    doc.circle(M + 8.5, y + 7.5 + o, 6.1, 'S');
    const x1 = M + 19;
    T((card.name || '').toUpperCase(), x1, y + 4.6 + o, { size: 12, bold: true });
    if (card.title) T(card.title, x1, y + 8.6 + o, { size: 7, bold: true });
    if (card.phone) T(formatMyPhoneLocal(card.phone), x1, y + 13.4 + o, { size: 13 * 1.2, bold: true }); // phone number +20% (13 pt -> 15.6 pt) // 016-331 3607 on the PDF / image
    const x2 = M + 108;
    if (card.company) T(card.company.toUpperCase(), x2, y + 4.6 + o, { size: 9, bold: true });
    if (card.address) {
      const lines = wrap(card.address, PW - M - x2 - 4 - rightW, 7).slice(0, 3);
      lines.forEach((ln, i) => T(ln, x2, y + 8.2 + o + i * 2.9, { size: 7, color: MUTED }));
    }
    let rx = PW - M - 3; // right edge for the right-hand items, working leftwards
    if (qr) {
      const qx = rx - QR;
      const qy = y + (h - QR) / 2;
      const quiet = 2;
      const u = QR / (qr.n + quiet * 2);
      doc.setFillColor(255, 255, 255);
      doc.rect(qx, qy, QR, QR, 'F');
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
      T('SCAN TO', qx - 2, y + h / 2 - 1.4, { size: 5.6, bold: true, align: 'right' });
      T('WHATSAPP', qx - 2, y + h / 2 + 1.4, { size: 5.6, bold: true, align: 'right' });
      rx = qx - 2 - 14 - 4;
    }
    let lx = rx - logosW;
    logos.forEach((l) => {
      doc.addImage(l.src, fmtOf(l.src), lx, y + (h - l.h) / 2, l.w, l.h);
      lx += l.w + 4;
    });
    y += h + 1.6;
  }
  const modelsTop = y;

  // ---------- footer (docs + notes) measured first so the tables get what is left
  const footW = PW - 2 * M;
  const noteLines = notes(s).flatMap((n) => wrap(n, footW - 2, 5));
  const docsText = `REQUIRED DOCUMENTS   Individual: ${DOCS.individual.join(', ')}.   Company (SSM): ${DOCS.company.join(', ')}.`;
  const docsLines = wrap(docsText, footW, 5.8, true);
  const footH = docsLines.length * DOC_LH + DOC_GAP + noteLines.length * NOTE_LH + 0.4;
  const modelsBottom = PH - M - footH;
  const avail = modelsBottom - modelsTop;

  // ---------- column grid inside one model table
  const colW = (PW - 2 * M - GAP) / 2;
  const frac = [0.19, 0.12, 0.13, 0.1, 0.11, 0.13, 0.13]; // variant, body, rebate, insurance, D/P 10%, monthly 10%, monthly 0% (no D/P 0% column: it is always RM0) // variant, body, rebate, insurance, [D/P, monthly] x 2 (the loan column is left out so the larger numbers fit)
  const sum = frac.reduce((a, b) => a + b, 0);
  const cw = frac.map((f) => (f / sum) * colW);
  const cx = [0];
  cw.forEach((w, i) => cx.push(cx[i] + w));

  const rowInfo = (g, k) => {
    const fs = 6.4 * k;
    return g.variants.map((v) => {
      const lines = wrap(v.rebate.text + (v.rebate.note ? '*' : ''), cw[2] - 1.6, fs * 1.3, true).length;
      const nameLines = wrap(v.name, cw[0] - 1.6, fs, true).length;
      const n = Math.max(lines, nameLines);
      return { v, n, h: 3.9 * k + (n - 1) * 3.2 * k };
    });
  };
  const blockH = (g, k) => BAR * k + HEAD_H * k + rowInfo(g, k).reduce((a, r) => a + r.h, 0) + (g.variants.some((v) => v.rebate.note) ? 2.6 * k : 0) + BLOCK_GAP * k;

  // pick the largest scale at which a sequential two-column split fits
  let k = 1.25;
  let split = 0;
  for (; k >= 0.6; k -= 0.02) {
    const hs = data.groups.map((g) => blockH(g, k));
    let best = { i: 0, max: Infinity };
    for (let i = 1; i < hs.length; i++) {
      const left = hs.slice(0, i).reduce((a, b) => a + b, 0);
      const right = hs.slice(i).reduce((a, b) => a + b, 0);
      if (Math.max(left, right) < best.max) best = { i, max: Math.max(left, right) };
    }
    split = best.i;
    if (best.max <= avail) break;
  }

  const drawBlock = (g, gi, x0, y0) => {
    const infos = rowInfo(g, k);
    const barH = BAR * k;
    const headH = HEAD_H * k;
    const fs = 6.4 * k;
    const note = g.variants.find((v) => v.rebate.note)?.rebate.note;
    const rowsH = infos.reduce((a, r) => a + r.h, 0);
    const totalH = barH + headH + rowsH + (note ? 2.6 * k : 0);

    // dark model bar with car + name
    doc.setFillColor(...INK);
    doc.roundedRect(x0, y0, colW, barH + 1, 1.2, 1.2, 'F');
    doc.setFillColor(...HEAD);
    doc.rect(x0, y0 + barH, colW, 1.2, 'F');
    let nx = x0 + 2;
    if (cars[gi]) {
      const ih = barH - 1.2;
      const iw = Math.min(ih * (carDims[gi].w / carDims[gi].h), 14);
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(x0 + 1, y0 + 0.6, iw + 1.4, ih, 0.8, 0.8, 'F');
      doc.addImage(cars[gi], fmtOf(cars[gi]), x0 + 1.7, y0 + 0.6 + 0.2, iw, ih - 0.4);
      nx = x0 + iw + 4.6;
    }
    T(g.name, nx, y0 + barH / 2, { size: 8.2 * k, bold: true, color: [255, 255, 255], charSpace: 0.3 });

    // column header
    const hy = y0 + barH;
    doc.setFillColor(...HEAD);
    doc.rect(x0, hy, colW, headH, 'F');
    const heads = [
      ['MODEL & VARIANT'], ['BODY', 'PRICE'], ['REBATE'], ['EST.', 'INSURANCE'],
      [`D/P ${dps[0]}%`], [`${s.years} YEARS`, `${dps[0]}% D/P`],
      [`${s.years} YEARS`, `${dps[1]}% D/P`],
    ];
    heads.forEach((lines, i) => {
      const em = i === 5 || i === 6;
      const right = i > 0;
      const px = right ? x0 + cx[i + 1] - 1.1 : x0 + 1.4;
      lines.forEach((ln, li) => {
        const yy = hy + headH / 2 + (li - (lines.length - 1) / 2) * 2.3 * k;
        T(ln, px, yy, { size: 5.3 * k, bold: true, color: em ? RED : [0, 0, 0], align: right ? 'right' : 'left' });
      });
    });

    // rows
    let ry = hy + headH;
    infos.forEach((r, ri) => {
      const v = r.v;
      if (ri % 2) { doc.setFillColor(...ZEBRA); doc.rect(x0, ry, colW, r.h, 'F'); }
      doc.setDrawColor(...LINE);
      doc.setLineWidth(0.12);
      doc.line(x0, ry + r.h, x0 + colW, ry + r.h);
      const mid = ry + r.h / 2;
      const nameLines = wrap(v.name, cw[0] - 1.6, fs, true);
      nameLines.forEach((ln, li) => T(ln, x0 + 1.4, mid + (li - (nameLines.length - 1) / 2) * 2.5 * k, { size: fs, bold: true, color: [0, 0, 0] }));
      const nfs = fs * 1.3; // numbers: bold and 30% larger
      const num = (i, text, o = {}) => T(text, x0 + cx[i + 1] - 1.1, mid, { size: nfs, bold: true, align: 'right', ...o });
      num(1, rm(v.body));
      const rl = wrap(v.rebate.text + (v.rebate.note ? '*' : ''), cw[2] - 1.6, nfs, true);
      rl.forEach((ln, li) => T(ln, x0 + cx[3] - 1.1, mid + (li - (rl.length - 1) / 2) * 3.2 * k, { size: nfs, bold: true, align: 'right', color: v.rebate.type === 'none' ? FAINT : INK }));
      num(3, rm(v.insurance));
      dps.forEach((p, set) => {
        const c = calc(v.body, v.insurance, { ...s, dpPercent: p });
        if (p > 0) num(4, rm(c.dp));
        num(set === 0 ? 5 : 6, rm(c.m90), { size: nfs * 1.08, color: set === 0 ? RED : INK });
      });
      ry += r.h;
    });
    if (note) T('* ' + note, x0 + 1.4, ry + 1.3 * k, { size: 4.8 * k, color: MUTED });

    // frame + set divider lines
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.25);
    [4, 6].forEach((i) => doc.line(x0 + cx[i], hy, x0 + cx[i], ry));
    doc.roundedRect(x0, y0, colW, totalH, 1.2, 1.2, 'S');
    return totalH;
  };

  let yl = modelsTop;
  let yr = modelsTop;
  data.groups.forEach((g, gi) => {
    if (gi < split) yl += drawBlock(g, gi, M, yl) + BLOCK_GAP * k;
    else yr += drawBlock(g, gi, M + colW + GAP, yr) + BLOCK_GAP * k;
  });

  // ---------- docs + notes
  let fy = modelsBottom + 0.4;
  docsLines.forEach((ln) => { T(ln, M, fy + 1.2, { size: 5.8, bold: true }); fy += DOC_LH; });
  fy += DOC_GAP;
  noteLines.forEach((ln) => { T(ln, M + 1, fy + 0.9, { size: 5, color: MUTED }); fy += NOTE_LH; });
}
