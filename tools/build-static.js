// Gera a versão só de leitura da app (pasta dist/) para publicar no GitHub Pages.
// Antes de gerar, vai buscar os resultados mais recentes das épocas que ainda não terminaram.
// Corre com: node tools/build-static.js   (usado pela atualização automática no GitHub)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEAMS, LEAGUES } from '../lib/teams.js';
import { refreshSeason } from '../lib/refresh.js';
import { refreshEvents, readEvents } from '../lib/events.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const rel = (p) => (typeof p === 'string' ? p.replace(/^\//, '') : p);

fs.rmSync(dist, { recursive: true, force: true });
fs.cpSync(path.join(root, 'public'), dist, { recursive: true });

// página: marca o modo só de leitura
const indexFile = path.join(dist, 'index.html');
fs.writeFileSync(indexFile, fs.readFileSync(indexFile, 'utf8').replace('<script type="module"', '<script>window.STATIC_SITE = true;</script>\n  <script type="module"'));

// épocas (as que estão a decorrer são atualizadas agora)
fs.mkdirSync(path.join(dist, 'data/seasons'), { recursive: true });
const list = [];
for (const f of fs.readdirSync(path.join(root, 'data/seasons')).filter((x) => x.endsWith('.json'))) {
  const season = JSON.parse(fs.readFileSync(path.join(root, 'data/seasons', f), 'utf8'));
  const unfinished = Object.values(season.leagues).some((l) => !l.matches?.length || l.matches.filter((m) => m.hg !== null).length < l.teams.length * (l.teams.length - 1));
  if (unfinished) {
    const report = await refreshSeason(season);
    console.log(`${season.id}: ` + Object.entries(report).map(([lg, r]) => `${lg} ${r.ok ? r.jogos + ' jogos' : 'erro ' + r.erro}`).join(', '));
  }
  if (unfinished) {
    try { console.log(`${season.id} detalhes: ` + JSON.stringify(await refreshEvents(season))); } catch (e) { console.log('detalhes: ' + e.message); }
  }
  fs.mkdirSync(path.join(dist, 'data/events'), { recursive: true });
  fs.writeFileSync(path.join(dist, 'data/events', f), JSON.stringify(readEvents(season.id)));
  fs.writeFileSync(path.join(dist, 'data/seasons', f), JSON.stringify(season));
  list.push({ id: season.id, label: season.label });
}
list.sort((a, b) => b.id.localeCompare(a.id));
fs.writeFileSync(path.join(dist, 'data/seasons.json'), JSON.stringify(list));

// símbolos e marcadores, com caminhos relativos (o site fica numa subpasta)
const assetsFile = path.join(root, 'data/assets.json');
const assets = fs.existsSync(assetsFile) ? JSON.parse(fs.readFileSync(assetsFile, 'utf8')) : {};
for (const t of Object.values(assets.teams || {})) t.logo = rel(t.logo);
for (const s of Object.values(assets.scorers || {})) for (const x of Object.values(s)) x.photo = rel(x.photo);
for (const k of Object.keys(assets.leagues || {})) assets.leagues[k] = rel(assets.leagues[k]);
fs.writeFileSync(path.join(dist, 'data/meta.json'), JSON.stringify({ teams: TEAMS, leagues: LEAGUES, assets, builtAt: new Date().toISOString() }));
fs.writeFileSync(path.join(dist, '.nojekyll'), '');
console.log(`Site gerado em dist/ com ${list.length} épocas`);
