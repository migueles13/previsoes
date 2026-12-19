import { assignRounds, maxRound, standingsAt, scorePrediction, cupBonus, leagueSeries, TIEBREAK } from './engine.js';
import { lineChart, leadChart } from './chart.js';

const $ = (s, r = document) => r.querySelector(s);
const main = $('#main');
const state = { meta: null, seasons: [], season: null, view: 'geral', round: {}, calc: {}, editLeague: 'pt', draft: null, dirty: false, timer: null, intro: true };

// Cores do tema (só apresentação: os dados da época não mudam)
const THEME_COLORS = { vicente: '#3b8dff', migas: '#ffc629' };
const LEAGUE_ACCENT = { pt: ['#12a15a', '#e0322b'], en: ['#8a4dff', '#00e38c'] };

// Pequenos ícones SVG
const ICON = {
  prev: '<svg viewBox="0 0 16 16"><path d="M11 2 4 8l7 6z"/></svg>',
  next: '<svg viewBox="0 0 16 16"><path d="m5 2 7 6-7 6z"/></svg>',
  play: '<svg viewBox="0 0 16 16"><path d="M4 1.5v13L14 8z"/></svg>',
  pause: '<svg viewBox="0 0 16 16"><path d="M3 2h4v12H3zm6 0h4v12H9z"/></svg>',
  up: '<svg viewBox="0 0 10 10"><path d="M5 1 10 8H0z"/></svg>',
  down: '<svg viewBox="0 0 10 10"><path d="M5 9 0 2h10z"/></svg>',
  cup: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M4 1h8v2h3v2a4 4 0 0 1-3.6 4A4 4 0 0 1 9 11.9V13h2v2H5v-2h2v-1.1A4 4 0 0 1 4.6 9 4 4 0 0 1 1 5V3h3zm8 4v2.8A2 2 0 0 0 13.4 5zM4 5H2.6A2 2 0 0 0 4 6.8z"/></svg>',
};

// ---------- util ----------
// No site publicado (GitHub Pages) não há servidor: os dados vêm de ficheiros e não se pode gravar
const STATIC = !!window.STATIC_SITE;
const staticUrl = (url) => url === '/api/meta' ? 'data/meta.json' : url === '/api/seasons' ? 'data/seasons.json' : url.startsWith('/api/events/') ? url.replace('/api/events/', 'data/events/') + '.json' : url.replace(/^\/api\/seasons\/([\w-]+)$/, 'data/seasons/$1.json');
const api = async (url, opts = {}) => {
  if (STATIC && opts.method) throw new Error('No link partilhado só se pode ver. As alterações fazem-se na app do computador.');
  const res = STATIC ? await fetch(staticUrl(url), { cache: 'no-cache' }) : await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const body = await res.json();
  if (!res.ok) throw new Error(body.erro || res.statusText);
  return body;
};
const team = (id) => state.meta.teams[id] || { name: id, short: id.slice(0, 3).toUpperCase(), color: '#555', alt: '#fff' };
const badge = (id) => {
  const t = team(id), logo = state.meta.assets?.teams?.[id]?.logo;
  if (logo) return `<img class="crest" src="${logo}" alt="" title="${t.name}" loading="lazy">`;
  return `<span class="badge" style="background:${t.color};color:${t.alt}" title="${t.name}">${t.short}</span>`;
};
const leagueMark = (lg) => { const src = state.meta.assets?.leagues?.[lg]; return src ? `<img class="lg-logo" src="${src}" alt="">` : `<span class="flag ${lg}"></span>`; };
// melhor marcador real da liga nesta época (zerozero)
const topScorer = (lg) => state.meta.assets?.scorers?.[state.season.id]?.[lg] || null;
const sameName = (a, b) => { const n = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); return !!a && !!b && (n(a) === n(b) || n(a).split(' ').pop() === n(b).split(' ').pop()); };
function scorerCard(lg, c, compact = false) {
  const top = topScorer(lg), picks = c.league.scorer?.picks;
  if (!top && !picks) return '';
  const ongoing = c.rounds < totalRounds(c.league);
  const photo = top?.photo ? `<img class="ph" src="${top.photo}" alt="${top.name}" loading="lazy">` : '<span class="ph none"></span>';
  return `<div class="scorer ${compact ? 'compact' : ''}">
    ${photo}
    <div class="sc-info">
      <span class="k">${ongoing ? 'Lidera os marcadores' : 'Melhor marcador'}</span>
      <span class="nm">${top ? top.name : 'Por decidir'}</span>
      ${top ? `<span class="g"><b>${top.goals}</b> ${top.goals === 1 ? 'golo' : 'golos'}</span>` : ''}
    </div>
    ${picks && !compact ? `<div class="picks">${players().map((p) => `<span class="${!ongoing && sameName(picks[p.id], top?.name) ? 'hit' : ''}" style="--pc:${p.color}"><b>${p.name}</b>${picks[p.id] || '—'}</span>`).join('')}</div>` : ''}
  </div>`;
}
const teamCell = (id) => `<span class="team">${badge(id)}${team(id).name}</span>`;
// escala visual: 0 certeiro, 1-2 perto, 3-5 cartão amarelo, 6+ cartão vermelho
const errCls = (e) => (e === 0 ? 'e0' : e === 1 ? 'e1' : e === 2 ? 'e2' : e <= 5 ? 'e3' : 'e4');
const errChip = (x) => `<span class="err ${errCls(x.err)}" title="Previsto ${x.pred}.º, está em ${x.real}.º"><span class="p">${x.pred}.º</span>${x.err ? '+' + x.err : '<i class="tick" aria-label="certeiro"></i>'}</span>`;
let _pl = { src: null, out: null };
const players = () => {
  const src = state.season.players;
  if (_pl.src !== src) _pl = { src, out: src.map((p) => ({ ...p, color: THEME_COLORS[p.id] || p.color })) };
  return _pl.out;
};
const pname = (id) => players().find((p) => p.id === id)?.name || id;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3200); }
const fmtDate = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-PT', { weekday: 'short', day: '2-digit', month: 'short' });
// cor de texto legível sobre uma cor de fundo
const inkOn = (hex) => {
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#17211c' : '#ffffff';
};

// ---------- cálculo por liga (com cache) ----------
function calc(lg) {
  if (state.calc[lg]) return state.calc[lg];
  const league = state.season.leagues[lg];
  if (!league) return null;
  const extra = liveExtra(lg, league);
  const s = leagueSeries(extra.length ? { ...league, matches: [...league.matches, ...extra] } : league, players(), TIEBREAK[lg]);
  const out = { league, ...s, live: extra.filter((m) => m.live), bonus: Object.fromEntries(players().map((p) => [p.id, cupBonus(league, p.id, state.season.cupBonus)])) };
  // estatísticas: jornadas à frente, maior vantagem
  out.led = Object.fromEntries(players().map((p) => [p.id, 0]));
  out.maxLead = Object.fromEntries(players().map((p) => [p.id, { gap: 0, round: 0 }]));
  if (players().length === 2) {
    const [a, b] = players();
    for (let i = 0; i < s.rounds; i++) {
      const diff = s.series[a.id][i] - s.series[b.id][i];
      if (diff < 0) out.led[a.id]++; if (diff > 0) out.led[b.id]++;
      const leader = diff < 0 ? a.id : b.id;
      if (Math.abs(diff) > out.maxLead[leader].gap) out.maxLead[leader] = { gap: Math.abs(diff), round: i + 1 };
    }
  }
  return (state.calc[lg] = out);
}
const roundOf = (lg) => state.round[lg] ?? calc(lg)?.rounds ?? 0;
const hasPreds = (league) => players().some((p) => league?.predictions?.[p.id]?.length);
const totalRounds = (league) => (league.teams.length - 1) * 2;

// ---------- marcador: o cachecol ----------
function scoreboard(scores, { label, detail = {}, high = false, gap = null }) {
  const [a, b] = players();
  const sa = scores[a.id], sb = scores[b.id];
  const leader = sa === sb ? null : (high ? sa > sb : sa < sb) ? a : b;
  const half = (p, cls) => `
    <div class="scarf-half ${cls}">
      <h2 class="scarf-name">${p.name}</h2>
      <div class="scarf-detail">${detail[p.id] || ''}</div>
      ${leader?.id === p.id ? `<span class="lead-tag">${ICON.cup}À frente</span>` : ''}
    </div>`;
  const intro = state.intro ? ' intro' : '';
  state.intro = false;
  return `
    <section class="scarf${intro}" style="--a:${a.color};--b:${b.color};--a-ink:${inkOn(a.color)};--b-ink:${inkOn(b.color)}" aria-label="Marcador">
      ${half(a, 'a')}
      <div class="scarf-score">
        <div class="digits" aria-label="${a.name} ${sa}, ${b.name} ${sb}"><span style="color:${a.color}">${sa}</span><span class="sep">–</span><span style="color:${b.color}">${sb}</span></div>
        <div class="round">${label}</div>
        <div class="gap">${gap ?? (leader ? `${leader.name} ganha por ${Math.abs(sa - sb)}` : 'Empate')}</div>
      </div>
      ${half(b, 'b')}
    </section>`;
}

// ---------- vista geral ----------
function renderGeral() {
  const leagues = ['pt', 'en'].filter((lg) => state.season.leagues[lg]);
  const totals = Object.fromEntries(players().map((p) => [p.id, 0]));
  const detail = Object.fromEntries(players().map((p) => [p.id, []]));
  for (const lg of leagues) {
    const c = calc(lg);
    for (const p of players()) {
      const v = (c.series[p.id][c.rounds - 1] ?? 0) + c.bonus[p.id];
      totals[p.id] += v;
      detail[p.id].push(`<span title="${state.meta.leagues[lg].name}"><span class="flag ${lg}"></span>${v}</span>`);
    }
  }
  const finished = leagues.every((lg) => { const c = calc(lg); return c.rounds && c.rounds === totalRounds(c.league); });
  let html = scoreboard(totals, {
    label: `Época ${state.season.label}, ${finished ? 'classificação final' : 'até agora'}` + liveNote(leagues.map(calc)),
    detail: Object.fromEntries(Object.entries(detail).map(([k, v]) => [k, v.join('')])),
  });

  html += liveStrip();
  html += `<div class="league-grid">` + leagues.map((lg) => {
    const c = calc(lg); const info = state.meta.leagues[lg]; const tot = totalRounds(c.league);
    const vals = Object.fromEntries(players().map((p) => [p.id, (c.series[p.id][c.rounds - 1] ?? 0) + c.bonus[p.id]]));
    const best = Math.min(...Object.values(vals));
    const lead = Object.values(vals).filter((v) => v === best).length === 1 ? best : null;
    return `<section class="card league-card" data-go="${lg}" tabindex="0" role="link" aria-label="Abrir ${info.name}">
      <h2>${leagueMark(lg)}${info.name}${c.live?.length ? `<span class="live-dot sm">${c.live.length} ao vivo</span>` : ''}<span class="open">${c.rounds ? `Jornada ${c.rounds} de ${tot}` : 'Sem jogos'}</span></h2>
      <div class="progress"><i style="width:${(c.rounds / tot) * 100}%"></i></div>
      <div class="spark" data-spark="${lg}"></div>
      ${scorerCard(lg, c, true)}
      ${players().map((p) => `<div class="league-row ${vals[p.id] === lead ? 'lead' : ''}">
        <span class="who" style="color:${p.color}">${p.name}</span>
        <span class="meta">${c.led[p.id]} ${c.led[p.id] === 1 ? 'jornada' : 'jornadas'} à frente${c.bonus[p.id] ? `, taças ${c.bonus[p.id]}` : ''}</span>
        <span class="pts" style="color:${p.color}">${vals[p.id]}</span></div>`).join('')}
    </section>`;
  }).join('') + `</div>`;

  // destaques: melhores e piores palpites no fim (ou jornada atual)
  html += `<div class="grid2">` + players().map((p) => {
    const picks = leagues.flatMap((lg) => {
      const c = calc(lg);
      const table = standingsAt(c.league.teams, c.rounded, c.rounds, TIEBREAK[lg], c.league.adjustments);
      return scorePrediction(c.league.predictions?.[p.id], table).rows.map((r) => ({ ...r, lg }));
    });
    const best = picks.filter((r) => r.err === 0);
    const worst = [...picks].sort((x, y) => y.err - x.err).slice(0, 5);
    return `<section class="card pick-card" style="--pc:${p.color}">
      <h2>Palpites do <span class="name">${p.name}</span><span class="hint">${best.length} ${best.length === 1 ? 'posição exata' : 'posições exatas'}</span></h2>
      <div class="hl-list">
        ${best.slice(0, 6).map((r) => `<div><span class="flag ${r.lg}"></span>${teamCell(r.id)}${errChip(r)}</div>`).join('') || '<div class="why">Ainda nenhum certeiro.</div>'}
      </div>
      <h3>Maiores falhanços</h3>
      <div class="hl-list">${worst.map((r) => `<div><span class="flag ${r.lg}"></span>${teamCell(r.id)}<span class="why">previu ${r.pred}.º, está ${r.real}.º</span><span class="err ${errCls(r.err)}">+${r.err}</span></div>`).join('')}</div>
    </section>`;
  }).join('') + `</div>`;

  main.innerHTML = html;
  for (const lg of leagues) {
    const c = calc(lg);
    lineChart($(`[data-spark="${lg}"]`), { players: players(), series: c.series, rounds: c.rounds, height: 90, compact: true });
  }
  main.querySelectorAll('[data-go]').forEach((e) => {
    e.addEventListener('click', () => setView(e.dataset.go));
    e.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); setView(e.dataset.go); } });
  });
}

// ---------- vista de liga ----------
function zoneClass(lg, pos, n) {
  if (lg === 'pt') return pos <= 2 ? 'zone-ucl' : pos <= 4 ? 'zone-uel' : pos === n - 2 ? 'zone-po' : pos > n - 2 ? 'zone-rel' : '';
  return pos <= 4 ? 'zone-ucl' : pos <= 6 ? 'zone-uel' : pos > n - 3 ? 'zone-rel' : '';
}

function renderLeague(lg) {
  const c = calc(lg);
  const info = state.meta.leagues[lg];
  if (!c || !c.rounds) {
    main.innerHTML = `<section class="card empty">Ainda não há jogos da ${info.name} nesta época.<br>Carrega em <b>⟳ Resultados</b> quando a época começar.</section>`;
    return;
  }
  const r = roundOf(lg);
  const table = standingsAt(c.league.teams, c.rounded, r, TIEBREAK[lg], c.league.adjustments);
  const sc = Object.fromEntries(players().map((p) => [p.id, scorePrediction(c.league.predictions?.[p.id], table)]));
  const isLast = r === c.rounds;
  const totals = Object.fromEntries(players().map((p) => [p.id, sc[p.id].total + (isLast ? c.bonus[p.id] : 0)]));
  const predPos = Object.fromEntries(players().map((p) => [p.id, Object.fromEntries(sc[p.id].rows.map((x) => [x.id, x]))]));
  const prev = r > 1 ? Object.fromEntries(players().map((p) => [p.id, c.series[p.id][r - 2]])) : null;

  const detail = Object.fromEntries(players().map((p) => {
    const delta = prev ? sc[p.id].total - prev[p.id] : 0;
    const arrow = !prev || delta === 0 ? 'igual à anterior' : delta < 0 ? `▼ ${-delta}, melhorou` : `▲ ${delta}, piorou`;
    const parts = [`${sc[p.id].exact} ${sc[p.id].exact === 1 ? 'exata' : 'exatas'}`, arrow];
    if (isLast && c.bonus[p.id]) parts.push(`taças ${c.bonus[p.id]}`);
    return [p.id, parts.map((x) => `<span>${x}</span>`).join('')];
  }));

  const liveIds = liveTeams(c);
  const fixtures = c.rounded.filter((m) => m.round === r);
  const n = c.league.teams.length;
  const [a, b] = players();
  const pct = c.rounds > 1 ? ((r - 1) / (c.rounds - 1)) * 100 : 100;

  main.innerHTML = `
    ${scoreboard(totals, { label: `${info.name}, jornada ${r}${isLast && r === totalRounds(c.league) ? ' (final)' : ''}` + (isLast ? liveNote([c]) : ''), detail })}
    <section class="card round-bar accent">
      <button class="icon-btn" id="prev" title="Jornada anterior" aria-label="Jornada anterior">${ICON.prev}</button>
      <button class="icon-btn play ${state.timer ? 'on' : ''}" id="play" title="${state.timer ? 'Parar' : 'Ver a época a passar'}" aria-label="${state.timer ? 'Parar' : 'Reproduzir a época'}">${state.timer ? ICON.pause : ICON.play}</button>
      <button class="icon-btn" id="next" title="Jornada seguinte" aria-label="Jornada seguinte">${ICON.next}</button>
      <div class="track" style="--n:${Math.max(1, c.rounds - 1)}">
        <span class="rlabel" style="margin-right:14px"><b>J${r}</b>de ${c.rounds}</span>
        <input type="range" id="slider" min="1" max="${c.rounds}" value="${r}" style="--p:${pct}%" aria-label="Jornada">
      </div>
    </section>
    <div class="chart-row">
      <section class="card">
        <h2>Evolução da pontuação<span class="hint">menos pontos é melhor; clica para ir a uma jornada</span></h2>
        <div id="chart"></div>
        <div class="legend">${players().map((p) => `<span><i style="background:${p.color}"></i>${p.name}</span>`).join('')}</div>
      </section>
      <div class="stats">
        <div class="stat"><span class="k">Jornadas à frente</span>
          <span class="v" style="color:${a.color}">${c.led[a.id]}</span><span></span><span class="v b" style="color:${b.color}">${c.led[b.id]}</span>
          <span class="who">${a.name}</span><span class="who b">${b.name}</span></div>
        <div class="stat"><span class="k">Maior vantagem</span>
          ${[a, b].map((p, i) => `<span class="v ${i ? 'b' : ''}" style="color:${p.color}">${c.maxLead[p.id].gap ? `${c.maxLead[p.id].gap}<small>J${c.maxLead[p.id].round}</small>` : '—'}</span>${i ? '' : '<span></span>'}`).join('')}
          <span class="who">${a.name}</span><span class="who b">${b.name}</span></div>
        <div class="stat"><span class="k">Posições exatas nesta jornada</span>
          <span class="v" style="color:${a.color}">${sc[a.id].exact}</span><span></span><span class="v b" style="color:${b.color}">${sc[b.id].exact}</span>
          <span class="who">${a.name}</span><span class="who b">${b.name}</span></div>
      </div>
    </div>
    <div class="table-grid">
      <section class="card">
        <h2>Classificação à jornada ${r}<span class="hint">posição prevista e erro de cada um</span></h2>
        <div class="table-wrap"><table>
          <thead><tr><th class="num">#</th><th>Equipa</th><th class="num">J</th><th class="num">DG</th><th class="num">Pts</th><th class="col-form">Forma</th>
            ${players().map((p) => `<th class="num" style="color:${p.color}">${p.name}</th>`).join('')}</tr></thead>
          <tbody>${table.map((t) => `<tr class="${zoneClass(lg, t.pos, n)}">
            <td class="num pos">${t.pos}</td><td>${teamCell(t.id)}${isLast && liveIds.has(t.id) ? '<span class="live-dot sm" title="Está a jogar agora">ao vivo</span>' : ''}</td>
            <td class="num">${t.p}</td><td class="num">${t.gd > 0 ? '+' : ''}${t.gd}</td><td class="num"><b>${t.pts}</b></td>
            <td class="col-form"><div class="form">${t.form.map((f) => `<span class="${f}">${f}</span>`).join('')}</div></td>
            ${players().map((p) => { const x = predPos[p.id][t.id]; return `<td class="num">${x ? errChip(x) : '—'}</td>`; }).join('')}
          </tr>`).join('')}</tbody>
          <tfoot><tr><td></td><td colspan="5" style="text-align:right;color:var(--muted)">Total da liga</td>
            ${players().map((p) => `<td class="num"><span class="tot" style="color:${p.color}">${sc[p.id].total}</span></td>`).join('')}</tr></tfoot>
        </table></div>
        <div class="zones">${lg === 'pt'
          ? '<span><i style="background:#3b8dff"></i>Champions</span><span><i style="background:#f08a24"></i>Liga Europa / Conference</span><span><i style="background:#b072ff"></i>Play-off</span><span><i style="background:#e5484d"></i>Descida</span>'
          : '<span><i style="background:#3b8dff"></i>Champions</span><span><i style="background:#f08a24"></i>Europa</span><span><i style="background:#e5484d"></i>Despromoção</span>'}</div>
        <div class="legend-err">Erro:<span class="err e0"><i class="tick"></i></span>certeiro<span class="err e1">+1</span><span class="err e2">+2</span><span class="err e3">+3 a +5</span>cartão amarelo<span class="err e4">+6 ou mais</span>cartão vermelho</div>
      </section>
      <section class="card">
        ${fixturesCard(lg, c, r)}
        ${(c.league.cups || []).length || c.league.scorer || topScorer(lg) ? `<h3>Taças e melhor marcador</h3><div class="trophies">
          ${(c.league.cups || []).map((cup) => `<div class="trophy">
            <span class="tn">${cup.name}</span>
            <span class="res ${cup.winner ? 'done' : ''}">${cup.winner ? 'Venceu ' + team(cup.winner).name : 'Por decidir'}</span>
            <div class="picks">${players().map((p) => `<span class="${cup.winner && cup.picks?.[p.id] === cup.winner ? 'hit' : ''}" style="--pc:${p.color}"><b>${p.name}</b>${cup.picks?.[p.id] ? team(cup.picks[p.id]).name : '—'}</span>`).join('')}</div>
          </div>`).join('')}
          ${scorerCard(lg, c)}</div>` : ''}
      </section>
    </div>`;

  lineChart($('#chart'), { players: players(), series: c.series, rounds: c.rounds, selected: r, onSelect: (v) => setRound(lg, v) });
  $('#slider').addEventListener('input', (e) => setRound(lg, +e.target.value));
  $('#prev').addEventListener('click', () => setRound(lg, Math.max(1, r - 1)));
  $('#next').addEventListener('click', () => setRound(lg, Math.min(c.rounds, r + 1)));
  // reage logo ao carregar: durante a reprodução a vista é redesenhada e um clique normal pode perder-se
  $('#play').addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); playPressed = true; togglePlay(lg); });
  $('#play').addEventListener('click', () => { if (playPressed) { playPressed = false; return; } togglePlay(lg); });
  bindFixtures(lg);
}

function setRound(lg, v) {
  const focusSlider = document.activeElement?.id === 'slider';
  state.round[lg] = v; renderLeague(lg);
  if (focusSlider) $('#slider')?.focus();
}
let playPressed = false;
function togglePlay(lg) {
  if (state.timer) { clearInterval(state.timer); state.timer = null; return renderLeague(lg); }
  const c = calc(lg);
  if (roundOf(lg) >= c.rounds) state.round[lg] = 1;
  state.timer = setInterval(() => {
    if (state.view !== lg || roundOf(lg) >= c.rounds) { clearInterval(state.timer); state.timer = null; if (state.view === lg) renderLeague(lg); return; }
    setRound(lg, roundOf(lg) + 1);
  }, 650);
  renderLeague(lg);
}

// ---------- editor de previsões ----------
function ensureDraft() {
  if (state.draft) return;
  state.draft = JSON.parse(JSON.stringify(state.season.leagues));
  for (const [lg, l] of Object.entries(state.draft)) {
    l.predictions ||= {};
    for (const p of players()) {
      const cur = (l.predictions[p.id] || []).filter((id) => l.teams.includes(id));
      l.predictions[p.id] = [...cur, ...l.teams.filter((id) => !cur.includes(id))];
    }
    l.cups ||= state.meta.leagues[lg].cups.map((name) => ({ name, winner: null, picks: {} }));
  }
}

function renderEdit() {
  ensureDraft();
  const lg = state.editLeague;
  const l = state.draft[lg];
  document.body.dataset.view = 'edit';
  const leagueTabs = ['pt', 'en'].filter((x) => state.draft[x]).map((x) =>
    `<button class="${x === lg ? 'on' : ''}" data-lg="${x}" aria-pressed="${x === lg}"><span class="flag ${x}"></span>${state.meta.leagues[x].name}</button>`).join('');
  if (!l) { main.innerHTML = `<section class="card empty">Sem dados para esta liga.</section>`; return; }
  const opts = (sel) => `<option value="">—</option>` + [...l.teams].sort((a, b) => team(a).name.localeCompare(team(b).name)).map((id) => `<option value="${id}" ${id === sel ? 'selected' : ''}>${team(id).name}</option>`).join('');
  main.innerHTML = `
    <section class="card edit-bar">
      <div class="seg" role="group" aria-label="Liga">${leagueTabs}</div>
      <div class="save-side">
        ${state.dirty ? '<span class="dirty">Alterações por gravar</span>' : ''}
        <button class="ghost" id="discard" ${state.dirty ? '' : 'disabled'}>Descartar</button>
        <button class="btn" id="save" ${state.dirty ? '' : 'disabled'}>Gravar previsões</button>
      </div>
    </section>
    <div class="editor-cols">
      ${players().map((p) => `<section class="card" style="--pc:${p.color}">
        <h2>Previsão do <span class="name">${p.name}</span><span class="hint">arrasta ou usa as setas</span></h2>
        <ol class="pred-list" data-player="${p.id}">
          ${l.predictions[p.id].map((id, i) => `<li draggable="true" data-i="${i}">${badge(id)}<span>${team(id).name}</span>
            <span class="mv"><button data-mv="-1" title="Subir" aria-label="Subir ${team(id).name}">${ICON.up}</button><button data-mv="1" title="Descer" aria-label="Descer ${team(id).name}">${ICON.down}</button></span></li>`).join('')}
        </ol>
      </section>`).join('')}
    </div>
    <section class="card">
      <h2>Taças<span class="hint">acertar no vencedor vale ${state.season.cupBonus}</span></h2>
      <div class="cups">
        <div class="cup-row cup-head"><span></span>${players().map((p) => `<span style="color:${p.color}">${p.name}</span>`).join('')}<span>Vencedor real</span></div>
        ${l.cups.map((cup, ci) => `<div class="cup-row"><span class="lbl">${cup.name}</span>
          ${players().map((p) => `<select data-cup="${ci}" data-pick="${p.id}" aria-label="${cup.name}: ${p.name}">${opts(cup.picks?.[p.id])}</select>`).join('')}
          <select data-cup="${ci}" data-pick="__winner" aria-label="${cup.name}: vencedor real">${opts(cup.winner)}</select></div>`).join('')}
      </div>
    </section>`;

  main.querySelectorAll('[data-lg]').forEach((b) => b.addEventListener('click', () => { state.editLeague = b.dataset.lg; renderEdit(); }));
  $('#save').addEventListener('click', save);
  $('#discard').addEventListener('click', () => { state.draft = null; state.dirty = false; renderEdit(); });
  const touch = () => { state.dirty = true; renderEdit(); };

  main.querySelectorAll('select[data-cup]').forEach((s) => s.addEventListener('change', () => {
    const cup = l.cups[+s.dataset.cup];
    if (s.dataset.pick === '__winner') cup.winner = s.value || null;
    else { cup.picks ||= {}; cup.picks[s.dataset.pick] = s.value || null; }
    touch();
  }));

  main.querySelectorAll('.pred-list').forEach((list) => {
    const arr = l.predictions[list.dataset.player];
    const move = (from, to) => { if (to < 0 || to >= arr.length || from === to) return; arr.splice(to, 0, arr.splice(from, 1)[0]); touch(); };
    let dragFrom = null;
    list.querySelectorAll('li').forEach((li) => {
      const i = +li.dataset.i;
      li.querySelectorAll('[data-mv]').forEach((b) => b.addEventListener('click', () => move(i, i + +b.dataset.mv)));
      li.addEventListener('dragstart', () => { dragFrom = i; li.classList.add('dragging'); });
      li.addEventListener('dragend', () => li.classList.remove('dragging'));
      li.addEventListener('dragover', (e) => { e.preventDefault(); li.classList.add('over'); });
      li.addEventListener('dragleave', () => li.classList.remove('over'));
      li.addEventListener('drop', (e) => { e.preventDefault(); li.classList.remove('over'); if (dragFrom !== null) move(dragFrom, i); dragFrom = null; });
    });
  });
}

async function save() {
  const leagues = Object.fromEntries(Object.entries(state.draft).map(([lg, l]) => [lg, { predictions: l.predictions, cups: l.cups }]));
  state.season = await api(`/api/seasons/${state.season.id}`, { method: 'PUT', body: JSON.stringify({ leagues }) });
  state.calc = {}; state.draft = null; state.dirty = false;
  toast('Previsões gravadas');
  renderEdit();
}

// ---------- histórico: todas as épocas ----------
const themed = (list) => list.map((p) => ({ ...p, color: THEME_COLORS[p.id] || p.color }));

// Resumo de uma época: pontos por liga, taças, posições exatas, campeões e vencedor
function summarize(season) {
  const ps = themed(season.players);
  const out = { id: season.id, label: season.label, short: season.label.replace(/^20/, ''), leagues: {}, total: {}, finished: true };
  for (const p of ps) out.total[p.id] = 0;
  for (const lg of ['pt', 'en']) {
    const league = season.leagues[lg];
    if (!league || !league.teams?.length) continue;
    const s = leagueSeries(league, ps, TIEBREAK[lg]);
    const final = standingsAt(league.teams, s.rounded, s.rounds, TIEBREAK[lg], league.adjustments);
    const done = s.rounds > 0 && s.rounds === totalRounds(league);
    if (!done) out.finished = false;
    const L = { series: s.series, rounds: s.rounds, of: totalRounds(league), done, champion: s.rounds ? final[0].id : null, score: {}, bonus: {}, exact: {}, cupsHit: {}, led: {} };
    for (const p of ps) {
      const sc = scorePrediction(league.predictions?.[p.id], final);
      L.bonus[p.id] = cupBonus(league, p.id, season.cupBonus);
      L.score[p.id] = (s.series[p.id][s.rounds - 1] ?? 0) + L.bonus[p.id];
      L.exact[p.id] = sc.exact;
      L.cupsHit[p.id] = (league.cups || []).filter((c) => c.winner && c.picks?.[p.id] === c.winner).length;
      out.total[p.id] += L.score[p.id];
    }
    const [a, b] = ps;
    L.winner = L.score[a.id] === L.score[b.id] ? null : L.score[a.id] < L.score[b.id] ? a.id : b.id;
    L.led = { [a.id]: 0, [b.id]: 0 };
    for (let i = 0; i < s.rounds; i++) { const d = s.series[a.id][i] - s.series[b.id][i]; if (d < 0) L.led[a.id]++; if (d > 0) L.led[b.id]++; }
    out.leagues[lg] = L;
  }
  const [a, b] = ps;
  out.winner = out.total[a.id] === out.total[b.id] ? null : out.total[a.id] < out.total[b.id] ? a.id : b.id;
  out.margin = Math.abs(out.total[a.id] - out.total[b.id]);
  return out;
}

async function loadAll() {
  const seasons = await Promise.all([...state.seasons].reverse().map((s) => api(`/api/seasons/${s.id}`)));
  state.all = seasons.filter((s) => Object.values(s.leagues).some((l) => themed(s.players).some((p) => l?.predictions?.[p.id]?.length)));
  state.allSum = state.all.map(summarize);
}

function renderAll() {
  const list = state.allSum || [];
  const ps = themed(state.all?.[0]?.players || state.season.players);
  const [a, b] = ps;
  if (!list.length) { main.innerHTML = '<section class="card empty">Ainda não há épocas com previsões.</section>'; return; }
  const done = list.filter((s) => s.finished);
  const live = list.filter((s) => !s.finished);
  const count = (fn) => Object.fromEntries(ps.map((p) => [p.id, done.filter((s) => fn(s) === p.id).length]));
  const wins = count((s) => s.winner);
  const ties = done.filter((s) => !s.winner).length;
  const sum = (fn, arr = done) => Object.fromEntries(ps.map((p) => [p.id, arr.reduce((t, s) => t + fn(s, p.id), 0)]));
  const pts = sum((s, id) => s.total[id]);
  const lgWins = Object.fromEntries(['pt', 'en'].map((lg) => [lg, Object.fromEntries(ps.map((p) => [p.id, done.filter((s) => s.leagues[lg]?.winner === p.id).length]))]));
  const exact = sum((s, id) => Object.values(s.leagues).reduce((t, L) => t + L.exact[id], 0));
  const cups = sum((s, id) => Object.values(s.leagues).reduce((t, L) => t + L.cupsHit[id], 0));
  const best = Object.fromEntries(ps.map((p) => [p.id, [...done].sort((x, y) => x.total[p.id] - y.total[p.id])[0]]));
  const bigWin = Object.fromEntries(ps.map((p) => [p.id, done.filter((s) => s.winner === p.id).sort((x, y) => y.margin - x.margin)[0]]));
  const range = `${list[0].label} a ${list[list.length - 1].label}`;
  const leader = wins[a.id] === wins[b.id] ? null : wins[a.id] > wins[b.id] ? a : b;

  let html = scoreboard(wins, {
    high: true,
    label: `Épocas ganhas, de ${done[0]?.label || '—'} a ${done[done.length - 1]?.label || '—'}${ties ? `, ${ties} ${ties === 1 ? 'empate' : 'empates'}` : ''}`,
    gap: leader ? `${leader.name} lidera por ${Math.abs(wins[a.id] - wins[b.id])}` : 'Tudo empatado',
    detail: Object.fromEntries(ps.map((p) => [p.id, `<span>${pts[p.id]} pontos no total</span><span>média ${(pts[p.id] / (done.length || 1)).toFixed(1)}</span>`])),
  });

  // gráficos de época a época
  const labels = list.map((s) => s.short + (s.finished ? '' : '*'));
  const perSeason = Object.fromEntries(ps.map((p) => [p.id, list.map((s) => s.total[p.id])]));
  // corrida: pontos acumulados de todas as épocas, jornada a jornada (positivo = ${a.name} à frente)
  const points = [], groups = [], prev = { [a.id]: 0, [b.id]: 0 };
  for (const s of list) {
    const Ls = Object.values(s.leagues), R = Math.max(0, ...Ls.map((L) => L.rounds));
    const start = points.length;
    const at = (id, r) => Ls.reduce((t, L) => t + (L.rounds ? L.series[id][Math.min(r, L.rounds) - 1] : 0) + (r === R ? L.bonus[id] : 0), 0);
    for (let r = 1; r <= R; r++) points.push({ v: (prev[b.id] + at(b.id, r)) - (prev[a.id] + at(a.id, r)), label: `${s.label}, jornada ${r}`, group: s.id });
    groups.push({ label: s.short + (s.finished ? '' : '*'), start, end: points.length - 1 });
    prev[a.id] += s.total[a.id]; prev[b.id] += s.total[b.id];
  }
  const allPts = { [a.id]: prev[a.id], [b.id]: prev[b.id] };
  const allLead = allPts[a.id] === allPts[b.id] ? null : allPts[a.id] < allPts[b.id] ? a : b;
  html += `<section class="card race">
      <h2>A corrida de todas as épocas<span class="hint">diferença de pontos acumulada, jornada a jornada; clica para abrir a época</span></h2>
      <p class="race-now">${allLead ? `Somando tudo, <b style="color:${allLead.color}">${allLead.name}</b> vai à frente por <b>${Math.abs(allPts[a.id] - allPts[b.id])}</b> ${Math.abs(allPts[a.id] - allPts[b.id]) === 1 ? 'ponto' : 'pontos'}${live.length ? ', contando a época que está a decorrer' : ''}.` : 'Somando tudo, estão empatados.'}</p>
      <div id="chartRace"></div>
    </section>
    <div class="grid2">
    <section class="card">
      <h2>Pontos em cada época<span class="hint">menos é melhor; clica para abrir a época${live.length ? '; * a decorrer' : ''}</span></h2>
      <div id="chartSeason"></div>
      <div class="legend">${ps.map((p) => `<span><i style="background:${p.color}"></i>${p.name}</span>`).join('')}</div>
    </section>
    RECORDS_SLOT
  </div>`;

  // recordes
  const tile = (k, va, vb, sa = '', sb = '') => `<div class="stat"><span class="k">${k}</span>
    <span class="v" style="color:${a.color}">${va}${sa ? `<small>${sa}</small>` : ''}</span><span></span><span class="v b" style="color:${b.color}">${vb}${sb ? `<small>${sb}</small>` : ''}</span>
    <span class="who">${a.name}</span><span class="who b">${b.name}</span></div>`;
  const records = `<div class="records">
    ${tile('Liga Portugal ganha', lgWins.pt[a.id], lgWins.pt[b.id])}
    ${tile('Premier League ganha', lgWins.en[a.id], lgWins.en[b.id])}
    ${tile('Melhor época', best[a.id]?.total[a.id] ?? '—', best[b.id]?.total[b.id] ?? '—', best[a.id]?.short, best[b.id]?.short)}
    ${tile('Maior vitória', bigWin[a.id] ? bigWin[a.id].margin : '—', bigWin[b.id] ? bigWin[b.id].margin : '—', bigWin[a.id]?.short, bigWin[b.id]?.short)}
    ${tile('Posições exatas', exact[a.id], exact[b.id])}
    ${tile('Taças acertadas', cups[a.id], cups[b.id])}
  </div>`;
  html = html.replace('RECORDS_SLOT', records);

  // época a época
  const cell = (L) => {
    if (!L) return '<td class="num">—</td>';
    const [va, vb] = [L.score[a.id], L.score[b.id]];
    return `<td class="duel"><span class="${L.winner === a.id ? 'w' : ''}" style="color:${a.color}">${va}</span><span class="dash">–</span><span class="${L.winner === b.id ? 'w' : ''}" style="color:${b.color}">${vb}</span>${L.done ? '' : `<small>J${L.rounds}</small>`}</td>`;
  };
  const champ = (L) => L?.champion ? `<span class="champ" title="${team(L.champion).name}">${badge(L.champion)}<span>${team(L.champion).name}${L.done ? '' : ' <small>líder</small>'}</span></span>` : '—';
  html += `<section class="card">
    <h2>Época a época<span class="hint">clica numa época para a abrir</span></h2>
    <div class="table-wrap"><table class="seasons-table">
      <thead><tr><th>Época</th><th class="num">${leagueMark('pt')} Liga Portugal</th><th class="num">${leagueMark('en')} Premier League</th><th class="num">Total</th><th>Vencedor</th><th>Campeões</th></tr></thead>
      <tbody>${[...list].reverse().map((s) => {
        const w = ps.find((p) => p.id === s.winner);
        return `<tr data-season="${s.id}" tabindex="0">
          <td class="sl"><b>${s.label}</b>${s.finished ? '' : '<small>a decorrer</small>'}</td>
          ${cell(s.leagues.pt)}${cell(s.leagues.en)}
          <td class="duel tot"><span class="${s.winner === a.id ? 'w' : ''}" style="color:${a.color}">${s.total[a.id]}</span><span class="dash">–</span><span class="${s.winner === b.id ? 'w' : ''}" style="color:${b.color}">${s.total[b.id]}</span></td>
          <td>${w ? `<span class="winner" style="--pc:${w.color};--ink:${inkOn(w.color)}">${s.finished ? '' : 'à frente: '}${w.name} <small>por ${s.margin}</small></span>` : '<span class="winner tie">Empate</span>'}</td>
          <td><div class="champs">${champ(s.leagues.pt)}${champ(s.leagues.en)}</div></td>
        </tr>`;
      }).join('')}</tbody>
    </table></div>
  </section>`;

  // melhores marcadores
  const scorers = [...list].reverse().map((s) => ({ s, pt: state.meta.assets?.scorers?.[s.id]?.pt, en: state.meta.assets?.scorers?.[s.id]?.en })).filter((x) => x.pt || x.en);
  if (scorers.length) html += `<section class="card">
    <h2>Melhores marcadores<span class="hint">segundo o zerozero.pt</span></h2>
    <div class="gallery">${scorers.map(({ s, pt, en }) => `<div class="g-season"><b>${s.label}</b>
      ${[['pt', pt], ['en', en]].map(([lg, x]) => x ? `<div class="g-player">${x.photo ? `<img src="${x.photo}" alt="" loading="lazy">` : '<span class="noph"></span>'}<span class="g-nm">${x.name}</span><span class="g-gl">${leagueMark(lg)}${x.goals} golos</span></div>` : '').join('')}
    </div>`).join('')}</div>
  </section>`;

  main.innerHTML = html;
  lineChart($('#chartSeason'), { players: ps, series: perSeason, rounds: list.length, labels, height: 260, onSelect: (i) => openSeason(list[i - 1].id) });
  leadChart($('#chartRace'), { a, b, points, groups, height: 300, onSelect: (id) => openSeason(id) });
  main.querySelectorAll('[data-season]').forEach((tr) => {
    tr.addEventListener('click', () => openSeason(tr.dataset.season));
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') openSeason(tr.dataset.season); });
  });
}

async function openSeason(id) {
  state.mode = 'season'; state.season = null;
  $('#season').value = id;
  state.view = 'geral';
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.view === 'geral'));
  await loadSeason(id);
  window.scrollTo({ top: 0 });
}

// ---------- navegação ----------
function setView(v) {
  if (STATIC && v === 'edit') v = 'geral';
  if (state.view === 'edit' && v !== 'edit' && state.dirty && !confirm('Tens alterações por gravar. Sair na mesma?')) return;
  if (v !== 'edit' && state.dirty) { state.draft = null; state.dirty = false; }
  state.view = v;
  if (state.timer) { clearInterval(state.timer); state.timer = null; }
  document.querySelectorAll('#tabs button').forEach((b) => { b.classList.toggle('active', b.dataset.view === v); b.setAttribute('aria-current', b.dataset.view === v ? 'page' : 'false'); });
  render();
  window.scrollTo({ top: 0 });
}

function render() {
  document.body.dataset.view = state.view;
  document.body.dataset.mode = state.mode === 'all' ? 'all' : 'season';
  if (state.mode === 'all') {
    const ps = themed(state.all?.[0]?.players || state.season?.players || []);
    if (ps.length === 2) $('#matchup').innerHTML = `<b style="color:${ps[0].color}">${ps[0].name}</b> vs <b style="color:${ps[1].color}">${ps[1].name}</b>, todas as épocas`;
    return renderAll();
  }
  if (!state.season) { main.innerHTML = '<section class="card empty">Ainda não há épocas. Cria uma com <b>＋ Época</b>.</section>'; return; }
  const [a, b] = players();
  $('#matchup').innerHTML = `<b style="color:${a.color}">${a.name}</b> vs <b style="color:${b.color}">${b.name}</b>, época ${state.season.label}`;
  if (state.view !== 'edit' && !Object.values(state.season.leagues).some(hasPreds)) {
    main.innerHTML = `<section class="card empty">Ainda não há previsões para ${state.season.label}.<br><button class="btn" id="goEdit">Introduzir previsões</button></section>`;
    $('#goEdit').addEventListener('click', () => setView('edit'));
    return;
  }
  if (state.view === 'geral') renderGeral();
  else if (state.view === 'edit') renderEdit();
  else renderLeague(state.view);
}

async function loadSeason(id) {
  state.season = await api(`/api/seasons/${id}`);
  state.events = await api(`/api/events/${id}`).catch(() => null);
  state.calc = {}; state.round = {}; state.md = {}; state.draft = null; state.dirty = false; state.intro = true;
  localStorage.setItem('season', id);
  render();
  if (typeof pollLive === 'function') setTimeout(pollLive, 0);
}

async function loadSeasons(selectId) {
  state.seasons = await api('/api/seasons');
  const sel = $('#season');
  sel.innerHTML = `<option value="__all">Todas as épocas</option>` + state.seasons.map((s) => `<option value="${s.id}">Época ${s.label}</option>`).join('');
  const id = selectId || localStorage.getItem('season');
  if (id === '__all' && state.seasons.length) { sel.value = '__all'; return enterAll(); }
  state.mode = 'season';
  sel.value = state.seasons.some((s) => s.id === id) ? id : state.seasons[0]?.id;
  if (sel.value) await loadSeason(sel.value); else render();
}

$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setView(b.dataset.view); });
$('#season').addEventListener('change', (e) => (e.target.value === '__all' ? enterAll() : openSeason(e.target.value)));
async function enterAll() {
  if (state.timer) { clearInterval(state.timer); state.timer = null; }
  state.mode = 'all'; state.intro = true;
  localStorage.setItem('season', '__all');
  main.innerHTML = '<section class="card empty">A juntar todas as épocas…</section>';
  await loadAll();
  if (!state.season && state.all.length) state.season = state.all[state.all.length - 1];
  render();
  window.scrollTo({ top: 0 });
}
$('#refresh').addEventListener('click', async (e) => {
  if (!state.season) return;
  const btn = e.currentTarget;
  btn.disabled = true; btn.textContent = '⟳ A descarregar…';
  try {
    const { season, report } = await api(`/api/seasons/${state.season.id}/refresh`, { method: 'POST' });
    state.season = season; state.calc = {}; state.round = {}; state.draft = null; state.dirty = false;
    toast(Object.entries(report).map(([lg, r]) => `${state.meta.leagues[lg].name}: ${r.ok ? r.jogos + ' jogos' : 'erro'}`).join(' · '));
    render();
  } catch (err) { toast('Erro: ' + err.message); }
  btn.disabled = false; btn.textContent = '⟳ Resultados';
});
$('#newSeason').addEventListener('click', async () => {
  const y = new Date().getFullYear(), m = new Date().getMonth();
  const start = m >= 6 ? y : y - 1;
  const suggestion = `${start}-${String(start + 1).slice(2)}`;
  const id = prompt('Nova época (formato AAAA-AA). Os jogos e equipas são descarregados do football-data.co.uk.', suggestion);
  if (!id) return;
  try {
    const { report } = await api('/api/seasons', { method: 'POST', body: JSON.stringify({ id: id.trim() }) });
    toast(`Época ${id} criada · ` + Object.entries(report).map(([lg, r]) => `${state.meta.leagues[lg].name}: ${r.ok ? r.jogos + ' jogos' : 'sem dados'}`).join(' · '));
    await loadSeasons(id.trim());
    setView('edit');
  } catch (err) { toast('Erro: ' + err.message); }
});
let lastW = window.innerWidth;
window.addEventListener('resize', () => {
  clearTimeout(window._rz);
  window._rz = setTimeout(() => { if (window.innerWidth !== lastW && state.view !== 'edit') { lastW = window.innerWidth; render(); } }, 150);
});

state.meta = await api('/api/meta');
if (STATIC) {
  document.body.classList.add('static');
  if (state.meta.builtAt) {
    const u = $('#updated'); u.hidden = false;
    u.textContent = 'Resultados de ' + new Date(state.meta.builtAt).toLocaleString('pt-PT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    u.title = 'O site atualiza-se sozinho várias vezes por dia';
  }
}
await loadSeasons();

// site partilhado: vê de minuto a minuto se há dados novos e atualiza sem recarregar a página
function showUpdated() {
  const u = $('#updated'); u.hidden = false;
  u.textContent = 'Atualizado às ' + new Date(state.meta.builtAt).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
  u.title = 'Os jogos ao vivo atualizam-se de 30 em 30 segundos; o resto de 5 em 5 minutos, sem precisares de recarregar';
}
if (STATIC && state.meta.builtAt) {
  showUpdated();
  setInterval(async () => {
    try {
      const meta = await api('/api/meta');
      if (meta.builtAt === state.meta.builtAt) return;
      state.meta = meta; showUpdated();
      if (state.mode === 'all') { state.all = null; return enterAll(); }
      if (!state.season || state.view === 'edit') return;
      state.season = await api(`/api/seasons/${state.season.id}`);
      state.events = await api(`/api/events/${state.season.id}`).catch(() => state.events);
      state.calc = {};
      render();
    } catch {}
  }, 60000);
}

// ---------- calendário, ao vivo, marcadores e vermelhos (data/events) ----------
function gameOf(lg, home, away) { return state.events?.[lg]?.games?.[home + '|' + away] || null; }
function fmtKick(iso) { return new Date(iso).toLocaleString('pt-PT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
function fmtDay(iso) { return new Date(iso).toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' }); }
function liveClock(g) { return (/^HT$|half/i.test(g.clock || '') ? 'Intervalo' : (g.clock || 'Ao vivo').replace(/^FT$/, 'Final')); }
function esc(s) { return String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch])); }

function eventsHtml(g) {
  if (!g || (!g.g?.length && !g.r?.length)) return '';
  const side = (s) => [
    ...g.g.filter((x) => x[2] === s).map((x) => `<li><i class="ev-goal" aria-label="golo"></i>${esc(x[1])}<small>${x[0]}${x[3] === 'pen' ? ' (pen.)' : x[3] === 'og' ? ' (p.b.)' : ''}</small></li>`),
    ...g.r.filter((x) => x[2] === s).map((x) => `<li class="red"><i class="ev-red" aria-label="cartão vermelho"></i>${esc(x[1] || 'Expulsão (nome não indicado)')}<small>${x[0]}</small></li>`),
  ].join('');
  return `<div class="ev"><ul class="eh">${side("h")}</ul><ul class="ea">${side("a")}</ul></div>`;
}

// uma linha de jogo: resultado final, ao vivo (com o minuto) ou a hora do jogo
function fxRow(lg, home, away, { final = null, kick = null, status = null, date = null } = {}) {
  const g = gameOf(lg, home, away);
  let score = final, cls = '', note = '';
  if (!score && g?.st === 'in') { score = g.s; cls = 'live'; note = `<span class="live-tag">${liveClock(g)}</span>`; }
  else if (!score && g?.st === 'post') score = g.s;
  if (score) {
    cls += score[0] > score[1] ? ' lw' : score[0] < score[1] ? ' rw' : '';
    if (!note) note = `<span class="date">${date ? fmtDate(date) : kick ? fmtKick(kick) : ''}</span>`;
  } else note = `<span class="date">${status === 'POSTPONED' ? 'Adiado' : kick ? fmtDay(kick) : ''}</span>`;
  const mid = score
    ? `<span class="sc" aria-label="${score[0]} a ${score[1]}"><span class="${score[0] > score[1] ? 'w' : ''}">${score[0]}</span><span class="${score[1] > score[0] ? 'w' : ''}">${score[1]}</span></span>`
    : `<span class="sc vs"><span>${kick ? new Date(kick).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' }) : '–'}</span></span>`;
  return `<div class="fx ${cls}">
    <span class="h"><span class="nm">${team(home).name}</span>${badge(home)}</span>${mid}<span class="a">${badge(away)}<span class="nm">${team(away).name}</span></span>
    ${note}${eventsHtml(g)}</div>`;
}

// ---- calendário cronológico: cada jornada mostra os seus jogos e os jogos em atraso marcados para essas datas ----
const DAY = 864e5;
// para cada jornada: a janela de datas da maioria dos jogos; jogos a mais de 10 dias dessa data estão "fora de época" (adiados ou remarcados)
function calendarPlan(fx) {
  const by = new Map();
  for (const f of fx) { if (!by.has(f[0])) by.set(f[0], []); by.get(f[0]).push(f); }
  const plan = new Map();
  for (const [md, list] of by) {
    const times = list.map((f) => +new Date(f[1])).sort((x, y) => x - y);
    const med = times[Math.floor(times.length / 2)];
    const own = list.filter((f) => Math.abs(+new Date(f[1]) - med) <= 10 * DAY);
    const ot = own.map((f) => +new Date(f[1]));
    plan.set(md, { md, own, moved: list.filter((f) => !own.includes(f)), from: Math.min(...ot), to: Math.max(...ot), guests: [] });
  }
  // cada jogo em atraso vai para a jornada cujas datas estão mais perto da nova data
  for (const p of plan.values()) for (const f of p.moved) {
    const t = +new Date(f[1]);
    let best = null, dist = Infinity;
    for (const q of plan.values()) { const d = t < q.from ? q.from - t : t > q.to ? t - q.to : 0; if (d < dist) { dist = d; best = q; } }
    if (best && best !== p && dist <= 7 * DAY && f[4] !== 'POSTPONED') { best.guests.push(f); f.placed = true; } else p.own.push(Object.assign([...f], { late: true }));
  }
  return plan;
}

// jornada a mostrar: a que tem jogos ao vivo, senão a primeira (por datas) com jogos por acabar
function currentMatchday(lg, plan, played) {
  const all = [...plan.values()].sort((x, y) => x.from - y.from);
  const games = (p) => [...p.own, ...p.guests];
  const live = all.find((p) => games(p).some((f) => gameOf(lg, f[2], f[3])?.st === 'in'));
  if (live) return live.md;
  const open = all.find((p) => p.own.some((f) => !f.late && !played.has(f[2] + '|' + f[3]) && f[4] !== 'POSTPONED'));
  return (open || all.at(-1)).md;
}

function fixturesCard(lg, c, r) {
  const fx = state.events?.[lg]?.fixtures;
  const results = new Map(c.league.matches.filter((m) => m.hg !== null).map((m) => [m.home + '|' + m.away, m]));
  if (!fx?.length) {
    // épocas antigas: jogos da jornada calculada, com marcadores e vermelhos
    const games = c.rounded.filter((m) => m.round === r);
    return `<h2>Jogos da jornada ${r}<span class="hint">${games.length} ${games.length === 1 ? 'jogo' : 'jogos'}</span></h2>
      <div class="fixtures">${games.map((m) => fxRow(lg, m.home, m.away, { final: [m.hg, m.ag], date: m.date })).join('') || '<div class="empty">Sem jogos</div>'}</div>`;
  }
  const plan = calendarPlan(fx);
  const mds = [...plan.keys()].sort((x, y) => x - y);
  state.md ||= {};
  const md = state.md[lg] ??= currentMatchday(lg, plan, new Set(results.keys()));
  const p = plan.get(md);
  // por ordem cronológica: jogos da jornada + jogos de outras jornadas em atraso nestas datas
  const rows = [...p.own.map((f) => ({ f, tag: f.late ? 'late' : '' })), ...p.guests.map((f) => ({ f, tag: 'guest' }))]
    .sort((x, y) => x.f[1].localeCompare(y.f[1]));
  const ownGames = p.own.filter((f) => !f.late);
  const done = rows.filter(({ f }) => results.has(f[2] + '|' + f[3])).length;
  const live = rows.filter(({ f }) => !results.has(f[2] + '|' + f[3]) && gameOf(lg, f[2], f[3])?.st === 'in').length;
  const away = p.moved.filter((f) => f.placed);
  const span = `${new Date(p.from).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' })}${p.to - p.from > DAY ? ' a ' + new Date(p.to).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' }) : ''}`;
  const row = ({ f, tag }) => {
    const m = results.get(f[2] + '|' + f[3]);
    const label = tag === 'guest' ? `<span class="fx-tag">Jornada ${f[0]}, em atraso</span>` : tag === 'late' ? `<span class="fx-tag">Em atraso</span>` : '';
    return label + fxRow(lg, f[2], f[3], { final: m ? [m.hg, m.ag] : null, kick: f[1], status: f[4] });
  };
  return `<h2 class="cal-head">Calendário
      <span class="md-nav">
        <button class="icon-btn sm" data-md="${mds[mds.indexOf(md) - 1] ?? ''}" ${md <= mds[0] ? 'disabled' : ''} aria-label="Jornada anterior">${ICON.prev}</button>
        <select class="md-pick" aria-label="Jornada do calendário">${mds.map((x) => `<option value="${x}" ${x === md ? 'selected' : ''}>Jornada ${x}</option>`).join('')}</select>
        <button class="icon-btn sm" data-md="${mds[mds.indexOf(md) + 1] ?? ''}" ${md >= mds.at(-1) ? 'disabled' : ''} aria-label="Jornada seguinte">${ICON.next}</button>
      </span></h2>
    <p class="cal-sum">${live ? `<b class="live-dot">${live} ao vivo</b>` : ''}${span}: ${done} de ${rows.length} jogos acabados${p.guests.length ? `, inclui ${p.guests.length} em atraso` : ''}</p>
    <div class="fixtures">${rows.map(row).join('')}</div>
    ${away.length ? `<p class="cal-moved">${away.length === 1 ? 'Um jogo desta jornada passou' : away.length + ' jogos desta jornada passaram'} para outra data: ${away.map((f) => `${team(f[2]).name}–${team(f[3]).name} (${fmtKick(f[1])})`).join('; ')}.</p>` : ''}`;
}

function bindFixtures(lg) {
  const card = $('.cal-head')?.closest('.card');
  if (!card) return;
  const go = (v) => { state.md[lg] = v; render(); };
  card.querySelectorAll('[data-md]').forEach((b) => b.addEventListener('click', () => go(+b.dataset.md)));
  card.querySelector('.md-pick')?.addEventListener('change', (e) => go(+e.target.value));
}

// faixa "ao vivo" no topo da vista Geral
function liveStrip() {
  const rows = [];
  for (const lg of ['pt', 'en']) {
    for (const [k, g] of Object.entries(state.events?.[lg]?.games || {})) {
      if (g.st !== 'in') continue;
      const [home, away] = k.split('|');
      rows.push(`<div class="live-item" data-go="${lg}">${leagueMark(lg)}${fxRow(lg, home, away)}</div>`);
    }
  }
  if (!rows.length) return '';
  return `<section class="card live-card"><h2><span class="live-dot">Ao vivo</span><span class="hint">atualiza de 30 em 30 segundos; os pontos já contam estes resultados</span></h2><div class="live-list">${rows.join('')}</div></section>`;
}

// ---------- ao vivo: jogos a decorrer contam já para os pontos ----------
// jogos que ainda não estão nos resultados oficiais: a decorrer (live) ou acabados há pouco
function liveExtra(lg, league) {
  const games = state.events?.[lg]?.games;
  if (!games || !state.events[lg].fixtures) return [];
  const have = new Set(league.matches.filter((m) => m.hg !== null).map((m) => m.home + '|' + m.away));
  const teams = new Set(league.teams);
  const today = new Date().toISOString().slice(0, 10);
  const out = [];
  for (const [k, g] of Object.entries(games)) {
    if (have.has(k) || !g.s || (g.st !== 'in' && g.st !== 'post')) continue;
    const [home, away] = k.split('|');
    if (teams.has(home) && teams.has(away)) out.push({ date: today, home, away, hg: g.s[0], ag: g.s[1], live: g.st === 'in' });
  }
  return out;
}
const liveTeams = (c) => new Set((c?.live || []).flatMap((m) => [m.home, m.away]));
function liveNote(list) {
  const n = list.reduce((a, c) => a + (c?.live?.length || 0), 0);
  return n ? `<span class="live-note"><span class="live-dot">Ao vivo</span>conta ${n === 1 ? 'o jogo que está' : `os ${n} jogos que estão`} a decorrer, pode mudar a cada golo</span>` : '';
}

// a página vai buscar os jogos a decorrer diretamente à ESPN (de 30 em 30 segundos quando há jogos)
const ESPN_LG = { pt: 'por.1', en: 'eng.1' };
function parseEspn(e, ids) {
  const c = e.competitions?.[0];
  if (!c) return null;
  const H = c.competitors.find((x) => x.homeAway === 'home'), A = c.competitors.find((x) => x.homeAway === 'away');
  const home = ids[H?.team?.id], away = ids[A?.team?.id];
  if (!home || !away) return null;
  const side = (id) => (String(id) === String(H.team.id) ? 'h' : 'a');
  const g = [], r = [];
  for (const d of c.details || []) {
    const who = d.athletesInvolved?.[0]?.displayName || '', min = d.clock?.displayValue || '';
    if (d.scoringPlay) g.push([min, who, side(d.team?.id), d.ownGoal ? 'og' : d.penaltyKick ? 'pen' : '']);
    else if (d.redCard) r.push([min, who, side(d.team?.id)]);
  }
  const st = c.status?.type?.state || 'pre';
  const game = { st, s: st === 'pre' ? null : [Number(H.score), Number(A.score)], g, r };
  if (st === 'in') game.clock = c.status.type.shortDetail || c.status.displayClock;
  return { key: home + '|' + away, game, kick: e.date };
}
let liveTimer = null;
async function pollLive() {
  clearTimeout(liveTimer);
  let soon = false;
  try {
    if (state.mode !== 'all' && state.season && state.events) {
      let changed = false;
      for (const lg of Object.keys(ESPN_LG)) {
        const L = state.events[lg];
        if (!L?.ids || !L.fixtures) continue;
        const j = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${ESPN_LG[lg]}/scoreboard`).then((r) => r.json());
        for (const e of j.events || []) {
          const x = parseEspn(e, L.ids);
          if (!x) continue;
          if (x.game.st === 'in' || Math.abs(new Date(x.kick) - Date.now()) < 3 * 3600e3) soon = true;
          const old = L.games[x.key];
          if (old?.st === 'post' && x.game.st !== 'post') continue;
          if (JSON.stringify(old) !== JSON.stringify(x.game)) { L.games[x.key] = x.game; changed = true; }
        }
      }
      if (changed && state.view !== 'edit') { state.calc = {}; render(); }
      const u = $('#updated');
      if (soon) {
        u.hidden = false; u.classList.add('is-live');
        u.textContent = 'Ao vivo, verificado às ' + new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        u.title = 'Há jogos agora: os resultados são verificados de 30 em 30 segundos';
      } else if (u.classList.contains('is-live')) { u.classList.remove('is-live'); if (state.meta.builtAt && STATIC) showUpdated(); else u.hidden = true; }
    }
  } catch {}
  liveTimer = setTimeout(pollLive, soon ? 30000 : 300000);
}
pollLive();
