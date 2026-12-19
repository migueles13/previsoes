// Sai com 0 se há jogos a decorrer ou a começar em breve (o GitHub agenda então a próxima atualização daqui a 5 minutos).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'data/events');
const now = Date.now();
let soon = false;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
  const ev = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  for (const lg of ['pt', 'en']) {
    const L = ev[lg];
    if (!L?.fixtures) continue;
    if (Object.values(L.games || {}).some((g) => g.st === 'in')) soon = true;
    // jogo que começa nos próximos 40 minutos ou começou há menos de 2h30
    if (L.fixtures.some((x) => { const t = +new Date(x[1]); return t - now < 40 * 60e3 && now - t < 150 * 60e3; })) soon = true;
  }
}
console.log(soon ? 'Há jogos: próxima atualização daqui a 5 minutos' : 'Sem jogos agora');
process.exit(soon ? 0 : 1);
