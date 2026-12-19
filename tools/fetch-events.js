// Recolhe marcadores, vermelhos e calendário de todas as épocas (demora uns minutos na primeira vez).
// node tools/fetch-events.js            -> todas as épocas, completo
// node tools/fetch-events.js 2026-27    -> só essa época
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { refreshEvents } from '../lib/events.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const only = process.argv[2];
for (const f of fs.readdirSync(path.join(root, 'data/seasons')).filter((x) => x.endsWith('.json')).sort()) {
  const season = JSON.parse(fs.readFileSync(path.join(root, 'data/seasons', f), 'utf8'));
  if (only && season.id !== only) continue;
  const t = Date.now();
  const rep = await refreshEvents(season, { full: true, log: true });
  console.log(season.id, JSON.stringify(rep), Math.round((Date.now() - t) / 1000) + 's');
}
