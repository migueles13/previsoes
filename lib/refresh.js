// Atualiza os jogos de uma época a partir do football-data.co.uk (usado pelo servidor e pela publicação)
import { fetchLeague } from './matches.js';
import { LEAGUES } from './teams.js';
import { addLiveResults } from './live.js';

export async function refreshSeason(season) {
  const report = {};
  for (const [lg, info] of Object.entries(LEAGUES)) {
    try {
      let matches = await fetchLeague(season.id, info.code);
      const league = (season.leagues[lg] ||= { teams: [], matches: [], predictions: {}, cups: info.cups.map((name) => ({ name, winner: null, picks: {} })) });
      let live = 0;
      try { const r = await addLiveResults(season.id, info.code, matches, league.teams); matches = r.matches; live = r.added; }
      catch (e) { console.log('[football-data.org] ' + e.message + ' (fico só com o CSV)'); }
      league.matches = matches;
      const teams = [...new Set(matches.flatMap((m) => [m.home, m.away]))].sort();
      if (teams.length) league.teams = teams;
      league.updatedAt = new Date().toISOString();
      report[lg] = { ok: true, jogos: matches.filter((m) => m.hg !== null).length, aoVivo: live };
    } catch (e) {
      report[lg] = { ok: false, erro: e.message };
    }
  }
  return report;
}
