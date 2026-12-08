// Prints the variant header lines (name, model code, engine capacity) of every price-list PDF on toyota.com.my.
// Used by the Follow Up Cust app to keep e-Hak "Vehicle Make/Model" names identical to the official price list.
// Usage: node scraper/pdf-headers.mjs > headers.txt
import { pdfRead } from './lib.mjs';

const BASE = 'https://www.toyota.com.my';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const get = async (u) => { const r = await fetch(u, { headers: { 'user-agent': UA } }); if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`); return Buffer.from(await r.arrayBuffer()); };

const html = (await get(BASE + '/en/price-and-model-tools/price-list.html')).toString('utf8');
const pdfs = [...new Set(html.match(/\/content\/dam\/malaysia\/price-list-maintenance-packages\/[^"'\s<>\\]*?\.pdf/g) || [])]
  .filter((u) => /\/1\.0-[^/]*\.pdf$/.test(u));
for (const p of pdfs) {
  try {
    const { lines } = await pdfRead(await get(BASE + p));
    const stop = lines.findIndex((l) => /Individual|Selling Price/i.test(typeof l === 'string' ? l : l.text || ''));
    const head = lines.slice(0, stop > 0 ? stop : 12).map((l) => (typeof l === 'string' ? l : l.text || JSON.stringify(l)));
    console.log('=== ' + p + '\n' + head.join('\n'));
  } catch (e) { console.log('=== ' + p + '\nERROR ' + e.message); }
}
