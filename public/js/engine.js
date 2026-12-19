// Motor de cálculo: classificação jornada a jornada e pontuação das previsões.
// Pontuação = soma de |posição real - posição prevista|. Menos pontos = melhor.

// Atribui a cada jogo uma "jornada": a maior entre o n.º de jogos de cada equipa
// (assim jogos adiados entram na jornada em que as duas equipas os completam).
export function assignRounds(matches) {
  const count = {};
  const played = matches.filter((m) => m.hg !== null && m.ag !== null);
  return played.map((m) => {
    count[m.home] = (count[m.home] || 0) + 1;
    count[m.away] = (count[m.away] || 0) + 1;
    return { ...m, round: Math.max(count[m.home], count[m.away]) };
  });
}

export function maxRound(rounded) {
  return rounded.reduce((a, m) => Math.max(a, m.round), 0);
}

// rule 'h2h' (Liga Portugal): empates em pontos resolvem-se primeiro pelo confronto direto.
// rule 'gd' (Premier League): diferença de golos, golos marcados.
// adjustments: pontos retirados/atribuídos fora dos jogos, ex. [{ team: 'Everton', pts: -10, round: 13 }]
export function standingsAt(teams, rounded, round, rule = 'gd', adjustments = []) {
  const t = {};
  for (const id of teams) t[id] = { id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] };
  for (const m of rounded) {
    if (m.round > round) continue;
    const h = t[m.home], a = t[m.away];
    if (!h || !a) continue;
    h.p++; a.p++;
    h.gf += m.hg; h.ga += m.ag; a.gf += m.ag; a.ga += m.hg;
    if (m.hg > m.ag) { h.w++; a.l++; h.pts += 3; h.form.push('V'); a.form.push('D'); }
    else if (m.hg < m.ag) { a.w++; h.l++; a.pts += 3; h.form.push('D'); a.form.push('V'); }
    else { h.d++; a.d++; h.pts++; a.pts++; h.form.push('E'); a.form.push('E'); }
  }
  for (const a of adjustments || []) if (a.round <= round && t[a.team]) t[a.team].pts += a.pts;
  const rows = Object.values(t).map((r) => ({ ...r, gd: r.gf - r.ga, form: r.form.slice(-5) }));
  const overall = (x, y) => y.gd - x.gd || y.gf - x.gf || x.id.localeCompare(y.id);
  rows.sort((x, y) => y.pts - x.pts || (rule === 'gd' ? overall(x, y) : 0));
  if (rule === 'h2h') {
    // Ordena cada grupo de equipas empatadas por mini-classificação entre elas
    const out = [];
    for (let i = 0; i < rows.length;) {
      let j = i;
      while (j < rows.length && rows[j].pts === rows[i].pts) j++;
      const group = rows.slice(i, j);
      if (group.length > 1) {
        const ids = new Set(group.map((g) => g.id));
        const mini = Object.fromEntries(group.map((g) => [g.id, { pts: 0, gd: 0 }]));
        for (const m of rounded) {
          if (m.round > round || !ids.has(m.home) || !ids.has(m.away)) continue;
          const h = mini[m.home], a = mini[m.away];
          h.gd += m.hg - m.ag; a.gd += m.ag - m.hg;
          if (m.hg > m.ag) h.pts += 3; else if (m.hg < m.ag) a.pts += 3; else { h.pts++; a.pts++; }
        }
        group.sort((x, y) => mini[y.id].pts - mini[x.id].pts || mini[y.id].gd - mini[x.id].gd || overall(x, y));
      }
      out.push(...group);
      i = j;
    }
    rows.splice(0, rows.length, ...out);
  }
  rows.forEach((r, i) => (r.pos = i + 1));
  return rows;
}

export const TIEBREAK = { pt: 'h2h', en: 'gd' };

// Erro de um jogador numa liga para uma dada classificação
export function scorePrediction(prediction, table) {
  const pos = Object.fromEntries(table.map((r) => [r.id, r.pos]));
  const rows = (prediction || []).map((id, i) => {
    const real = pos[id];
    return { id, pred: i + 1, real, err: real ? Math.abs(real - (i + 1)) : 0 };
  });
  return { rows, total: rows.reduce((a, r) => a + r.err, 0), exact: rows.filter((r) => r.err === 0).length };
}

export function cupBonus(league, playerId, bonus) {
  return (league.cups || []).reduce(
    (a, c) => a + (c.winner && c.picks?.[playerId] === c.winner ? bonus : 0), 0);
}

// Série completa: pontuação de cada jogador em cada jornada de uma liga
export function leagueSeries(league, players, rule = 'gd') {
  const rounded = assignRounds(league.matches || []);
  const n = maxRound(rounded);
  const series = Object.fromEntries(players.map((p) => [p.id, []]));
  for (let r = 1; r <= n; r++) {
    const table = standingsAt(league.teams, rounded, r, rule, league.adjustments);
    for (const p of players) series[p.id].push(scorePrediction(league.predictions?.[p.id], table).total);
  }
  return { rounded, rounds: n, series };
}
