// Detalhes dos jogos: marcadores, cartões vermelhos e resultado ao vivo (ESPN, sem chave),
// e o calendário completo com as jornadas oficiais (football-data.org, com a chave).
// Guarda tudo em data/events/<época>.json, sem mexer nos ficheiros das épocas.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matcher, token } from './live.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(root, 'data/events');
const ESPN = { pt: 'por.1', en: 'eng.1' };
const FD = { pt: 'PPL', en: 'PL' };

export const eventsFile = (id) => path.join(DIR, `${id}.json`);
export function readEvents(id) {
  const f = eventsFile(id);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { pt: { games: {} }, en: { games: {} } };
}
function writeEvents(id, ev) {
  fs.mkdirSync(DIR, { recursive: true });
  ev.updatedAt = new Date().toISOString();
  fs.writeFileSync(eventsFile(id), JSON.stringify(ev));
}

const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(url, opts, tries = 4) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, opts);
      if (r.ok) return await r.json();
      if (i >= tries - 1 || (r.status < 500 && r.status !== 429)) throw new Error('HTTP ' + r.status);
    } catch (e) { if (i >= tries - 1) throw e; }
    await sleep(1500 * (i + 1));
  }
}

// um jogo da ESPN -> { s:[golos casa, fora], st:'pre'|'in'|'post', clock, g:[[min, jogador, 'h'|'a', 'pen'|'og'|'']], r:[[min, jogador, 'h'|'a']] }
function parseGame(e, find) {
  const c = e.competitions?.[0];
  if (!c) return null;
  const H = c.competitors.find((x) => x.homeAway === 'home'), A = c.competitors.find((x) => x.homeAway === 'away');
  const home = find(H.team), away = find(A.team);
  if (!home || !away) return { unknown: [!home && H.team.displayName, !away && A.team.displayName].filter(Boolean) };
  const side = (id) => (String(id) === String(H.team.id) ? 'h' : 'a');
  const g = [], r = [];
  for (const d of c.details || []) {
    const who = d.athletesInvolved?.[0]?.displayName || '';
    const min = d.clock?.displayValue || '';
    if (d.scoringPlay) g.push([min, who, side(d.team?.id), d.ownGoal ? 'og' : d.penaltyKick ? 'pen' : '']);
    else if (d.redCard) r.push([min, who, side(d.team?.id)]);
  }
  // a ESPN às vezes repete eventos (ou manda um sem nome no mesmo minuto)
  const uniq = (list) => list.filter((e, i) => list.findIndex((o) => o[0] === e[0] && o[2] === e[2] && (o[1] === e[1] || !e[1])) === i);
  g.splice(0, g.length, ...uniq(g)); r.splice(0, r.length, ...uniq(r));
  const st = c.status?.type?.state || 'pre';
  const game = { st, s: st === 'pre' ? null : [Number(H.score), Number(A.score)], g, r };
  if (st === 'in') game.clock = c.status.type.shortDetail || c.status.displayClock;
  return { key: home + '|' + away, game, date: e.date, ids: { [H.team.id]: home, [A.team.id]: away } };
}

// vai buscar os dias [from, to] (Date) de uma liga à ESPN e junta-os em ev[lg].games
export async function fetchEspnDays(lg, teams, from, to, ev, { parallel = 6, log = false } = {}) {
  const find = matcher(teams);
  const days = [];
  for (let d = new Date(from); d <= to; d.setUTCDate(d.getUTCDate() + 1)) days.push(ymd(d));
  const unknown = new Set();
  let pending = false, i = 0, n = 0;
  const L = (ev[lg] ||= { games: {} });
  L.games ||= {};
  async function worker() {
    while (i < days.length) {
      const day = days[i++];
      const j = await getJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/${ESPN[lg]}/scoreboard?dates=${day}`);
      for (const e of j.events || []) {
        const x = parseGame(e, find);
        if (!x) continue;
        if (x.unknown) { x.unknown.forEach((u) => unknown.add(u)); continue; }
        Object.assign((L.ids ||= {}), x.ids);
        const old = L.games[x.key];
        // jogo adiado aparece também no dia original, por jogar: não estragar o resultado já guardado
        if (old?.st === 'post' && x.game.st !== 'post') continue;
        // manter nomes de vermelhos já completados (zerozero) e não repor repetidos já retirados
        if (old?.r && x.game.st === 'post' && old.st === 'post') x.game.r = old.r.length <= x.game.r.length && x.game.r.some((r) => !r[1]) ? old.r : x.game.r;
        if (x.game.st !== 'post') pending = true;
        L.games[x.key] = x.game; n++;
      }
    }
  }
  await Promise.all(Array.from({ length: parallel }, worker));
  if (unknown.size) console.log(`[ESPN ${lg}] equipas que não reconheci: ${[...unknown].join(', ')}`);
  if (log) console.log(`[ESPN ${lg}] ${days.length} dias, ${n} jogos`);
  return { pending };
}

// calendário oficial (jornada, data/hora, estado) do football-data.org
export async function fetchFixtures(seasonId, lg, teams, ev) {
  const key = token();
  if (!key) return false;
  const d = await getJson(`https://api.football-data.org/v4/competitions/${FD[lg]}/matches?season=${seasonId.slice(0, 4)}`, { headers: { 'X-Auth-Token': key } }, 2);
  const find = matcher(teams);
  const fx = [];
  for (const m of d.matches || []) {
    const home = find(m.homeTeam), away = find(m.awayTeam);
    if (home && away) fx.push([m.matchday, m.utcDate, home, away, m.status]);
  }
  if (fx.length) (ev[lg] ||= { games: {} }).fixtures = fx;
  return fx.length > 0;
}

// atualização rápida (de 15 em 15 min): calendário + dias desde o último dia fechado até amanhã
export async function refreshEvents(season, { full = false, log = false } = {}) {
  const ev = readEvents(season.id);
  const startYear = Number(season.id.slice(0, 4));
  const seasonStart = new Date(Date.UTC(startYear, 6, 15)), seasonEnd = new Date(Date.UTC(startYear + 1, 5, 10));
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  const report = {};
  for (const lg of Object.keys(ESPN)) {
    const league = season.leagues[lg];
    if (!league?.teams?.length) continue;
    try {
      const L = (ev[lg] ||= { games: {} });
      const end = new Date(Math.min(seasonEnd, +today + 86400000));
      let from = full || !L.doneThrough ? seasonStart : new Date(L.doneThrough + 'T00:00:00Z');
      if (!full) from = new Date(Math.max(+seasonStart, Math.min(+from, +today - 2 * 86400000)));
      if (from <= end) await fetchEspnDays(lg, league.teams, from, end, ev, { log });
      // último dia em que já não há jogos por acabar
      const open = Object.values(L.games).some((g) => g.st === 'in');
      L.doneThrough = new Date(+end - (open ? 2 : 1) * 86400000).toISOString().slice(0, 10);
      if (+end >= +seasonEnd) L.doneThrough = seasonEnd.toISOString().slice(0, 10);
      if (+today <= +seasonEnd + 86400000) {
        try { await fetchFixtures(season.id, lg, league.teams, ev); } catch (e) { console.log(`[calendário ${lg}] ${e.message}`); }
      }
      report[lg] = { ok: true, jogos: Object.keys(L.games).length, aoVivo: Object.values(L.games).filter((g) => g.st === 'in').length };
    } catch (e) {
      report[lg] = { ok: false, erro: e.message };
    }
  }
  writeEvents(season.id, ev);
  return report;
}
