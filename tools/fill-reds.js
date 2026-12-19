// Completa os cartões vermelhos sem nome (a ESPN não diz quem foi, normalmente treinadores ou banco)
// com a ficha do jogo no zerozero. Precisa de data/zz/ (node tools/crosscheck-zz.js).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const H = { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://www.zerozero.pt/' } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const toks = (s) => norm(s).split(/[ -]+/).filter((w) => w.length > 2);
const close = (x, y) => x === y || (x.length > 4 && y.length > 4 && x.slice(0, 5) === y.slice(0, 5));
const same = (a, b) => toks(a).some((w) => toks(b).some((v) => close(w, v)));

// expulsões da ficha do jogo: [{ name, coach }]
async function zzReds(url) {
  const t = (await (await fetch('https://www.zerozero.pt' + url, H)).text()).replace(/\s+/g, ' ');
  const out = [];
  const re = /<a href="\/(jogador|treinador)\/[^"]+">([^<]+)<\/a><\/div><\/div><\/div><div class="events">(.*?)<\/div><\/div>/g;
  for (const m of t.matchAll(re)) if (/class="icn_zerozero red"/.test(m[3])) out.push({ name: m[2].replace(/&nbsp;/g, ' ').replace(/\s*\(C\)\s*$/, '').trim(), coach: m[1] === 'treinador' });
  return out;
}

let filled = 0, missing = 0, dup = 0;
for (const f of fs.readdirSync(path.join(root, 'data/events')).filter((x) => x.endsWith('.json')).sort()) {
  const id = f.replace('.json', '');
  const evFile = path.join(root, 'data/events', f);
  const ev = JSON.parse(fs.readFileSync(evFile, 'utf8'));
  for (const lg of ['pt', 'en']) {
    const zzFile = path.join(root, 'data/zz', `${id}-${lg}.json`);
    if (!fs.existsSync(zzFile)) continue;
    const zz = JSON.parse(fs.readFileSync(zzFile, 'utf8'));
    for (const [k, g] of Object.entries(ev[lg]?.games || {})) {
      const blank = g.r.filter((r) => !r[1]);
      if (!blank.length || !zz[k]) continue;
      const reds = await zzReds(zz[k].url);
      await sleep(600);
      const named = g.r.filter((r) => r[1]);
      const rest = reds.filter((x) => !named.some((r) => same(r[1], x.name)));
      if (reds.length && reds.length === named.length) {
        // a ESPN repetiu um vermelho que já tem nome: tira-se o repetido
        g.r = named; dup += blank.length;
      } else blank.forEach((r, i) => {
        const x = rest[i];
        if (x) { r[1] = x.name + (x.coach ? ' (treinador)' : ''); filled++; } else missing++;
      });
      console.log(`${id} ${lg} ${k}: zerozero ${reds.map((x) => x.name).join(' / ') || 'nenhum'} -> ${g.r.map((r) => r[0] + ' ' + (r[1] || '?')).join(', ')}`);
    }
  }
  fs.writeFileSync(evFile, JSON.stringify(ev));
}
console.log(`Preenchidos ${filled}, repetidos retirados ${dup}, por preencher ${missing}`);
