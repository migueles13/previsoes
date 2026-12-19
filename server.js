// Servidor 100% local, sem dependências: serve a interface e guarda os dados em data/seasons/*.json
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';
import { refreshSeason } from './lib/refresh.js';
import { schedulePublish } from './lib/publish.js';
import { refreshEvents, readEvents } from './lib/events.js';
import { TEAMS, LEAGUES } from './lib/teams.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(root, 'public');
const SEASONS = path.join(root, 'data', 'seasons');
const PORT = Number(process.env.PORT) || 5173;
fs.mkdirSync(SEASONS, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const validId = (id) => /^\d{4}-\d{2}$/.test(id);
const seasonFile = (id) => path.join(SEASONS, `${id}.json`);
const readSeason = (id) => JSON.parse(fs.readFileSync(seasonFile(id), 'utf8'));
const writeSeason = (s) => {
  // Cópia de segurança da versão anterior antes de gravar
  if (fs.existsSync(seasonFile(s.id))) fs.copyFileSync(seasonFile(s.id), seasonFile(s.id) + '.bak');
  fs.writeFileSync(seasonFile(s.id), JSON.stringify(s, null, 1));
  schedulePublish(root, `Atualiza época ${s.id}`);
};

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}
async function readBody(req) {
  let data = '';
  for await (const chunk of req) data += chunk;
  return data ? JSON.parse(data) : {};
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const parts = url.pathname.split('/').filter(Boolean);
  try {
    if (parts[0] === 'api') {
      if (req.method === 'GET' && parts[1] === 'meta') {
        // símbolos e melhores marcadores vindos do zerozero (tools/fetch-assets.js)
        const assetsFile = path.join(root, 'data', 'assets.json');
        const assets = fs.existsSync(assetsFile) ? JSON.parse(fs.readFileSync(assetsFile, 'utf8')) : {};
        return send(res, 200, { teams: TEAMS, leagues: LEAGUES, assets });
      }
      if (req.method === 'GET' && parts[1] === 'events' && validId(parts[2])) return send(res, 200, readEvents(parts[2]));
      if (parts[1] === 'seasons') {
        const id = parts[2];
        if (!id && req.method === 'GET') {
          const list = fs.readdirSync(SEASONS).filter((f) => f.endsWith('.json')).map((f) => {
            const s = readSeason(f.replace('.json', ''));
            return { id: s.id, label: s.label };
          }).sort((a, b) => b.id.localeCompare(a.id));
          return send(res, 200, list);
        }
        if (!id && req.method === 'POST') {
          const body = await readBody(req);
          if (!validId(body.id)) return send(res, 400, { erro: 'Época inválida (usa o formato 2026-27)' });
          if (fs.existsSync(seasonFile(body.id))) return send(res, 409, { erro: 'Essa época já existe' });
          const prev = fs.readdirSync(SEASONS).filter((f) => f.endsWith('.json')).sort().pop();
          const players = prev ? readSeason(prev.replace('.json', '')).players : [
            { id: 'vicente', name: 'Vicente', color: '#38bdf8' }, { id: 'migas', name: 'Migas', color: '#facc15' }];
          const season = { id: body.id, label: body.id.replace('-', '/'), cupBonus: -2, players, leagues: {} };
          const report = await refreshSeason(season);
          writeSeason(season);
          return send(res, 201, { season, report });
        }
        if (!validId(id) || !fs.existsSync(seasonFile(id))) return send(res, 404, { erro: 'Época não encontrada' });
        if (req.method === 'GET' && !parts[3]) return send(res, 200, readSeason(id));
        if (req.method === 'PUT' && !parts[3]) {
          const body = await readBody(req);
          const season = readSeason(id);
          // Só se alteram previsões, taças e jogadores; os jogos vêm do football-data
          for (const [lg, l] of Object.entries(body.leagues || {})) {
            if (!season.leagues[lg]) continue;
            if (l.predictions) season.leagues[lg].predictions = l.predictions;
            if (l.cups) season.leagues[lg].cups = l.cups;
            if (l.scorer) season.leagues[lg].scorer = l.scorer;
          }
          if (body.players) season.players = body.players;
          writeSeason(season);
          return send(res, 200, season);
        }
        if (req.method === 'POST' && parts[3] === 'refresh') {
          const season = readSeason(id);
          const report = await refreshSeason(season);
          try { report.detalhes = await refreshEvents(season); } catch (e) { console.log('[detalhes] ' + e.message); }
          writeSeason(season);
          return send(res, 200, { season, report });
        }
      }
      return send(res, 404, { erro: 'Não encontrado' });
    }

    // Ficheiros estáticos
    let file = path.normalize(path.join(PUBLIC, url.pathname === '/' ? 'index.html' : url.pathname));
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUBLIC, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    console.error(e);
    send(res, 500, { erro: e.message });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  const link = `http://localhost:${PORT}`;
  console.log(`\n  ⚽  Previsões a correr em ${link}\n  (Ctrl+C para parar)\n`);
  if (process.argv.includes('--open')) exec(`start "" "${link}"`);
});
