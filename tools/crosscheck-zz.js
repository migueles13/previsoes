// Compara os resultados da app com o calendário do zerozero (todas as épocas).
// node tools/crosscheck-zz.js  -> escreve data/zz/<época>-<liga>.json e mostra as diferenças
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matcher } from '../lib/live.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ED = {
  pt: { '2021-22': 156405, '2022-23': 165864, '2023-24': 175797, '2024-25': 187713, '2025-26': 201241, '2026-27': 218294 },
  en: { '2021-22': 155962, '2022-23': 165592, '2023-24': 175435, '2024-25': 187394, '2025-26': 202015, '2026-27': 219695 },
};
const H = { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://www.zerozero.pt/' } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const strip = (s) => s.replace(/<[^>]+>/g, '').trim();

async function zzSeason(edId) {
  const games = [];
  for (let page = 1; page < 20; page++) {
    const url = `https://www.zerozero.pt/edicao/x/${edId}/calendario?fase_in=0&equipa=0&estado=&filtro=&op=calendario&page=${page}`;
    const t = (await (await fetch(url, H)).text()).replace(/\s+/g, ' ');
    let n = 0;
    for (const row of t.split(/<tr[ >]/).slice(1)) {
      const cells = row.split(/<td[ >]/).slice(1).map((c) => c.split('</td>')[0]).map((c) => c.slice(c.indexOf('>') + 1));
      const gi = cells.findIndex((c) => /href="\/jogo\//.test(c));
      if (gi < 2) continue;
      const link = cells[gi].match(/href="(\/jogo\/[^"\/]+\/(\d+))"/);
      const date = cells.find((c) => /^\d{4}-\d{2}-\d{2}$/.test(strip(c)));
      const home = strip(cells[gi - 1]) || strip(cells[gi - 2]), away = strip(cells[gi + 1]) || strip(cells[gi + 2]);
      const sc = strip(cells[gi]).match(/^(\d+)-(\d+)$/);
      const md = cells.map(strip).find((c) => /^J\d+$/.test(c));
      games.push({ date: date && strip(date), home, away, hg: sc ? +sc[1] : null, ag: sc ? +sc[2] : null, md: md ? +md.slice(1) : null, id: link[2], url: link[1] });
      n++;
    }
    if (!n) break;
    await sleep(700);
  }
  return games;
}

const outDir = path.join(root, 'data/zz');
fs.mkdirSync(outDir, { recursive: true });
let problems = 0;
for (const f of fs.readdirSync(path.join(root, 'data/seasons')).filter((x) => x.endsWith('.json')).sort()) {
  const season = JSON.parse(fs.readFileSync(path.join(root, 'data/seasons', f), 'utf8'));
  for (const lg of ['pt', 'en']) {
    const L = season.leagues[lg];
    const zz = await zzSeason(ED[lg][season.id]);
    const find = matcher(L.teams);
    const unknown = new Set(), map = {};
    for (const g of zz) {
      const fix = (n) => (n === 'Sporting' ? 'Sporting CP' : n);
      g.h = find({ name: fix(g.home) }); g.a = find({ name: fix(g.away) });
      if (!g.h) unknown.add(g.home); if (!g.a) unknown.add(g.away);
      if (g.h && g.a) map[g.h + '|' + g.a] = g;
    }
    fs.writeFileSync(path.join(outDir, `${season.id}-${lg}.json`), JSON.stringify(map));
    const diffs = [];
    for (const m of L.matches.filter((m) => m.hg !== null)) {
      const z = map[m.home + '|' + m.away];
      if (!z) diffs.push(`${m.home}-${m.away}: não está no zerozero`);
      else if (z.hg !== m.hg || z.ag !== m.ag) diffs.push(`${m.date} ${m.home} ${m.hg}-${m.ag} ${m.away}  | zerozero ${z.hg}-${z.ag} (${z.url})`);
    }
    const playedZz = Object.values(map).filter((g) => g.hg !== null).length;
    console.log(`${season.id} ${lg}: zerozero ${zz.length} jogos (${playedZz} com resultado), app ${L.matches.length}; diferenças ${diffs.length}${unknown.size ? '; nomes por reconhecer: ' + [...unknown].join(', ') : ''}`);
    diffs.slice(0, 12).forEach((d) => console.log('   ' + d));
    problems += diffs.length;
  }
}
console.log('Total de diferenças:', problems);
