// data/raw.json → 분석 → site/ (웹페이지 + data.js) 만들기
const fs = require('fs'), path = require('path');
const L = require('./web/logic.js');
const CFG = JSON.parse(fs.readFileSync('config.json', 'utf8'));
const raw = JSON.parse(fs.readFileSync(process.argv[2] || 'data/raw.json', 'utf8'));

const keep = CFG.keep_bars || 300, minBars = CFG.min_bars || 250, minAmt = CFG.min_amount20_won || 0;
// 기준일 = 가장 많은 종목이 가진 마지막 날짜
const cnt = {};
for (const s of raw.stocks) { const d = s.rows[s.rows.length - 1][0]; cnt[d] = (cnt[d] || 0) + 1; }
const asof = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a] || (a < b ? 1 : -1))[0];

let analyzed = 0, skipStale = 0, skipAmt = 0, skipShort = 0;
const out = [];
for (const s of raw.stocks) {
  const rows = s.rows.slice(-keep);
  if (rows.length < minBars) { skipShort++; continue; }
  const last = rows[rows.length - 1];
  if (last[0] !== asof || last[5] === 0) { skipStale++; continue; }
  let amt = 0; const w = rows.slice(-20);
  for (const r of w) amt += r[4] * r[5];
  amt /= w.length;
  if (amt < minAmt) { skipAmt++; continue; }
  const bars = rows.map(r => ({ o: r[1], h: r[2], l: r[3], c: r[4], v: r[5] }));
  let sum;
  try { sum = L.summarize(bars, L.analyze(bars)); } catch (e) { console.error('분석 오류', s.code, e.message); continue; }
  analyzed++;
  if (sum.pull || sum.watch || sum.status === 'sq' || sum.status === 'brk')
    out.push({ code: s.code, name: s.name, market: s.market === 'KOSDAQ GLOBAL' ? 'KOSDAQ' : s.market, rows, amt20: Math.round(amt), cap: s.marcap == null ? null : Math.round(s.marcap) });
}
out.sort((a, b) => (a.code < b.code ? -1 : 1));
const kst = new Date(new Date(raw.fetched_at || Date.now()).getTime() + 9 * 3600e3).toISOString();
const updated = `${kst.slice(5, 7)}/${kst.slice(8, 10)} ${kst.slice(11, 16)}`;
const meta = { asof, updated, universe: analyzed, built_at: new Date().toISOString(), skipped: { stale: skipStale, lowAmount: skipAmt, short: skipShort } };

fs.rmSync('site', { recursive: true, force: true });
fs.mkdirSync('site', { recursive: true });
for (const f of fs.readdirSync('web')) fs.copyFileSync(path.join('web', f), path.join('site', f));
fs.writeFileSync('site/data.js', 'window.__DATA__=' + JSON.stringify({ meta, stocks: out }) + ';');
// 브라우저가 옛날 data.js를 붙잡고 있지 않도록 주소에 기준일을 붙임
let html = fs.readFileSync('site/index.html', 'utf8').replace('src="data.js"', `src="data.js?v=${asof}-${Date.now()}"`);
fs.writeFileSync('site/index.html', html);
console.log(`기준일 ${asof} · 분석 ${analyzed}종목(기준일 아님 ${skipStale}, 거래대금 미달 ${skipAmt}, 기간 부족 ${skipShort}) → 화면에 ${out.length}종목`);
