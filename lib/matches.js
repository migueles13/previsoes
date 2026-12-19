// Leitura dos CSV do football-data.co.uk e descarga de resultados
export function parseCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  const header = lines.shift().split(',');
  const idx = (n) => header.indexOf(n);
  const [iD, iH, iA, iHG, iAG] = ['Date', 'HomeTeam', 'AwayTeam', 'FTHG', 'FTAG'].map(idx);
  const out = [];
  for (const line of lines) {
    const c = line.split(',');
    if (!c[iH] || !c[iA]) continue;
    const [d, m, y] = c[iD].split('/');
    const year = y.length === 2 ? '20' + y : y;
    const hg = c[iHG] === '' ? null : Number(c[iHG]);
    const ag = c[iAG] === '' ? null : Number(c[iAG]);
    out.push({ date: `${year}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`, home: c[iH], away: c[iA], hg, ag });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// "2025-26" -> "2526"
export function seasonCode(id) {
  const [a, b] = id.split('-');
  return a.slice(2) + b.slice(-2);
}

export async function fetchLeague(seasonId, leagueCode) {
  const url = `https://www.football-data.co.uk/mmz4281/${seasonCode(seasonId)}/${leagueCode}.csv`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Não consegui descarregar ${url} (HTTP ${res.status})`);
  return parseCsv(await res.text());
}
