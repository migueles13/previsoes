// Resultados quase em tempo real do football-data.org (plano grátis).
// Complementa o CSV do football-data.co.uk: junta os jogos já acabados que o CSV ainda não tem.
// A chave vem da variável FOOTBALL_DATA_TOKEN (GitHub) ou do ficheiro football-data.key (neste computador).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const COMP = { P1: 'PPL', E0: 'PL' };

export function token() {
  if (process.env.FOOTBALL_DATA_TOKEN) return process.env.FOOTBALL_DATA_TOKEN.trim();
  const f = path.join(root, 'football-data.key');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim() : null;
}

// palavras que identificam cada equipa nos nomes do football-data.org
const ALIAS = {
  'Benfica': ['benfica'], 'Sp Lisbon': ['sporting clube de portugal', 'sporting cp', 'sporting lisbon'], 'Porto': ['porto'],
  'Sp Braga': ['braga'], 'Guimaraes': ['vitoria', 'guimaraes'], 'Estoril': ['estoril'], 'Famalicao': ['famalicao'],
  'Casa Pia': ['casa pia'], 'Rio Ave': ['rio ave'], 'Arouca': ['arouca'], 'Gil Vicente': ['gil vicente'], 'Santa Clara': ['santa clara'],
  'Moreirense': ['moreirense'], 'Nacional': ['nacional'], 'Alverca': ['alverca'], 'AVS': ['avs', 'aves', 'afs'], 'Estrela': ['estrela', 'est amadora', 'amadora'],
  'Tondela': ['tondela'], 'Maritimo': ['maritimo'], 'Academico Viseu': ['viseu', 'academico'], 'Vizela': ['vizela'], 'Portimonense': ['portimonense'],
  'Belenenses': ['belenenses', 'b sad'], 'Pacos Ferreira': ['pacos'], 'Boavista': ['boavista'], 'Chaves': ['chaves'], 'Farense': ['farense'],
  'Arsenal': ['arsenal'], 'Liverpool': ['liverpool'], 'Man City': ['manchester city', 'man city'], 'Chelsea': ['chelsea'],
  'Man United': ['manchester united', 'man united'], 'Tottenham': ['tottenham'], 'Newcastle': ['newcastle'], 'Aston Villa': ['aston villa'],
  'Fulham': ['fulham'], 'Brighton': ['brighton'], 'Crystal Palace': ['crystal palace'], 'West Ham': ['west ham'],
  "Nott'm Forest": ['nottingham'], 'Brentford': ['brentford'], 'Bournemouth': ['bournemouth'], 'Everton': ['everton'],
  'Wolves': ['wolverhampton', 'wolves'], 'Burnley': ['burnley'], 'Leeds': ['leeds'], 'Sunderland': ['sunderland'],
  'Leicester': ['leicester'], 'Southampton': ['southampton'], 'Watford': ['watford'], 'Norwich': ['norwich'], 'Luton': ['luton'],
  'Sheffield United': ['sheffield'], 'Coventry': ['coventry'], 'Hull': ['hull'], 'Ipswich': ['ipswich'],
};
const norm = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ');

export function matcher(candidates) {
  return (team) => {
    const text = ' ' + norm(`${team.name} | ${team.shortName || ''} | ${team.displayName || ''} | ${team.shortDisplayName || ''}`) + ' ';
    const hits = candidates.filter((id) => (ALIAS[id] || [norm(id)]).some((a) => text.includes(' ' + a + ' ') || text.includes(' ' + a)));
    return hits.length === 1 ? hits[0] : null;
  };
}

// junta ao CSV os jogos acabados que só o football-data.org já tem; devolve a lista nova
export async function addLiveResults(seasonId, leagueCode, csvMatches, knownTeams) {
  const key = token();
  if (!key || !COMP[leagueCode]) return { matches: csvMatches, added: 0 };
  const year = seasonId.slice(0, 4);
  const res = await fetch(`https://api.football-data.org/v4/competitions/${COMP[leagueCode]}/matches?season=${year}&status=FINISHED`, { headers: { 'X-Auth-Token': key } });
  if (!res.ok) throw new Error(`football-data.org respondeu HTTP ${res.status}`);
  const data = await res.json();
  const teams = knownTeams?.length ? knownTeams : [...new Set(csvMatches.flatMap((m) => [m.home, m.away]))];
  const find = matcher(teams);
  const have = new Set(csvMatches.map((m) => m.home + '|' + m.away));
  const out = [...csvMatches], unknown = new Set();
  for (const m of data.matches || []) {
    const ft = m.score?.fullTime;
    if (ft?.home == null || ft?.away == null) continue;
    const home = find(m.homeTeam), away = find(m.awayTeam);
    if (!home) unknown.add(m.homeTeam.name);
    if (!away) unknown.add(m.awayTeam.name);
    if (!home || !away || have.has(home + '|' + away)) continue;
    out.push({ date: m.utcDate.slice(0, 10), home, away, hg: ft.home, ag: ft.away });
    have.add(home + '|' + away);
  }
  if (unknown.size) console.log(`[football-data.org] equipas que não reconheci: ${[...unknown].join(', ')}`);
  out.sort((a, b) => a.date.localeCompare(b.date));
  return { matches: out, added: out.length - csvMatches.length };
}
