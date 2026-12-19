// Vai buscar ao zerozero.pt os símbolos das equipas e o melhor marcador (com foto) de cada época.
// Grava as imagens em public/img e o índice em data/assets.json. Corre com: node tools/fetch-assets.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ZZ = 'https://www.zerozero.pt';
const H = { headers: { 'User-Agent': 'Mozilla/5.0', Referer: ZZ + '/' } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Edições no zerozero (id da página de cada época)
const ED = {
  pt: { '2021-22': 156405, '2022-23': 165864, '2023-24': 175797, '2024-25': 187713, '2025-26': 201241, '2026-27': 218294 },
  en: { '2021-22': 155962, '2022-23': 165592, '2023-24': 175435, '2024-25': 187394, '2025-26': 202015, '2026-27': 219695 },
};

// nome no zerozero -> id usado nos dados (football-data.co.uk)
const NAMES = {
  'FC Porto': 'Porto', 'SC Braga': 'Sp Braga', 'Gil Vicente': 'Gil Vicente', 'Vitória SC': 'Guimaraes', Sporting: 'Sp Lisbon',
  Benfica: 'Benfica', 'Marítimo': 'Maritimo', 'FC Arouca': 'Arouca', 'FC Famalicão': 'Famalicao', 'Boavista FC': 'Boavista',
  'Casa Pia AC': 'Casa Pia', 'FC Vizela': 'Vizela', Moreirense: 'Moreirense', 'Rio Ave': 'Rio Ave', Nacional: 'Nacional',
  'Estoril Praia': 'Estoril', 'CD Tondela': 'Tondela', 'Est. Amadora': 'Estrela', AFS: 'AVS', 'FC Alverca': 'Alverca',
  'Santa Clara': 'Santa Clara', 'Académico': 'Academico Viseu', Farense: 'Farense', 'GD Chaves': 'Chaves',
  Portimonense: 'Portimonense', 'Paços de Ferreira': 'Pacos Ferreira', 'B SAD': 'Belenenses',
  'Manchester City': 'Man City', 'Manchester United': 'Man United', 'Ipswich Town': 'Ipswich', Everton: 'Everton',
  Bournemouth: 'Bournemouth', 'Hull City': 'Hull', Brentford: 'Brentford', Newcastle: 'Newcastle', 'Crystal Palace': 'Crystal Palace',
  'Brighton & Hove Albion': 'Brighton', Liverpool: 'Liverpool', Fulham: 'Fulham', 'Leeds United': 'Leeds', 'Aston Villa': 'Aston Villa',
  'Nottingham Forest': "Nott'm Forest", Chelsea: 'Chelsea', Sunderland: 'Sunderland', Tottenham: 'Tottenham', Arsenal: 'Arsenal',
  Burnley: 'Burnley', Wolverhampton: 'Wolves', 'West Ham': 'West Ham', 'Leicester City': 'Leicester', Southampton: 'Southampton',
  Watford: 'Watford', 'Norwich City': 'Norwich', 'Luton Town': 'Luton', 'Sheffield United': 'Sheffield United', 'Coventry City': 'Coventry',
};
const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([a-z-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#039;/g, "'").replace(/&quot;/g, '"');

async function download(url, file) {
  const out = path.join(root, 'public', file);
  if (fs.existsSync(out)) return '/' + file.replace(/\\/g, '/');
  const r = await fetch(url, H);
  if (!r.ok || !/image/.test(r.headers.get('content-type') || '')) throw new Error(`${url}: HTTP ${r.status}`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()));
  await sleep(150);
  return '/' + file.replace(/\\/g, '/');
}

const assetsFile = path.join(root, 'data', 'assets.json');
const assets = fs.existsSync(assetsFile) ? JSON.parse(fs.readFileSync(assetsFile, 'utf8')) : {};
assets.teams ||= {}; assets.scorers ||= {}; assets.leagues ||= {};
const unknown = new Set();

for (const [lg, eds] of Object.entries(ED)) {
  for (const [season, id] of Object.entries(eds)) {
    const html = await (await fetch(`${ZZ}/edicao/x/${id}`, H)).text();
    await sleep(300);
    // símbolos das equipas
    for (const m of html.matchAll(/<img\b[^>]*>/g)) {
      const a = attrs(m[0]);
      const src = (a.src || a['data-src'] || '').split('?')[0];
      const mm = src.match(/logos\/equipas\/(\d+_imgbank[^/]*\.png)$/);
      if (!mm || !a.alt || a.alt === 'Logo') continue;
      const name = decode(a.alt), fid = NAMES[name];
      if (!fid) { unknown.add(name); continue; }
      if (assets.teams[fid]?.logo) continue;
      assets.teams[fid] = { zz: name, logo: await download(`${ZZ}/img_icon/150x150/logos/equipas/${mm[1]}`, `img/teams/${slug(fid)}.png`) };
    }
    // melhor marcador: caixa "MELHOR MARCADOR" da página (nome, clube, golos); se faltar, a frase das perguntas frequentes
    let faq = null, player = null;
    const flat = html.replace(/\s+/g, ' ');
    const end = flat.indexOf('MAIS ASSIST'), start = flat.toUpperCase().lastIndexOf('MELHOR MARCADOR', end);
    if (end > 0 && start > 0) {
      const box = flat.slice(start, end);
      const parts = box.replace(/<[^>]+>/g, '|').split('|').map((s) => s.trim()).filter(Boolean);
      const gi = parts.indexOf('Golos');
      player = box.match(/href="(\/jogador\/([a-z0-9-]+)\/(\d+))/);
      if (gi >= 3 && player) faq = [null, parts.slice(1, gi - 2).join(' '), parts[gi - 1]];
    }
    if (!faq) {
      faq = html.match(/O melhor marcador d[ao] [^<]*? é o ([^<,]+), com (\d+) golos?/);
      player = html.match(/href="(\/jogador\/([a-z0-9-]+)\/(\d+))/);
    }
    if (faq && player) {
      const ph = await (await fetch(ZZ + player[1], H)).text();
      await sleep(300);
      const og = (ph.match(/property="og:image" content="([^"]+)"/) || [])[1]?.split('?')[0] || '';
      const club = decode((ph.match(/<div class="zz-enthdr-club"[\s\S]*?alt="([^"]+)"/) || [])[1] || '');
      let photo = null;
      const rel = og.match(/\/img\/(jogadores\/.+\.(?:png|jpg))$/);
      if (rel) {
        try { photo = await download(`${ZZ}/img_icon/200x200/${rel[1]}`, `img/players/${player[2]}.${rel[1].split('.').pop()}`); }
        catch { photo = await download(og, `img/players/${player[2]}.${rel[1].split('.').pop()}`); }
      }
      (assets.scorers[season] ||= {})[lg] = { name: decode(faq[1]).trim(), goals: +faq[2], photo, zz: ZZ + player[1] };
      console.log(`${season} ${lg}: ${faq[1]} (${faq[2]}) ${photo ? 'com foto' : 'sem foto'} ${club}`);
    } else console.log(`${season} ${lg}: sem melhor marcador`);
  }
}
// símbolos das competições
assets.leagues.pt = await download(`${ZZ}/img_icon/150x150/logos/competicoes/3_imgbank_d1_20201013161540.png`, 'img/leagues/pt.png').catch(() => null);
assets.leagues.en = await download(`${ZZ}/img_icon/150x150/logos/competicoes/4_imgbank_pl_20250226175331.png`, 'img/leagues/en.png').catch(() => null);

fs.writeFileSync(assetsFile, JSON.stringify(assets, null, 1));
console.log(`Equipas com símbolo: ${Object.keys(assets.teams).length}`);
if (unknown.size) console.log('Nomes sem correspondência:', [...unknown].join(', '));
