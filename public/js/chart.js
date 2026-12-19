// Gráfico de linhas em SVG: pontuação de cada jogador por jornada (menos = melhor)
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
};

let tip;
function tooltip() {
  if (!tip) { tip = document.createElement('div'); tip.className = 'tip'; document.body.appendChild(tip); }
  return tip;
}

export function lineChart(container, { players, series, rounds, selected, onSelect, height = 300, compact = false, labels = null }) {
  container.innerHTML = '';
  const W = container.clientWidth || 800, H = height;
  const pad = compact ? { l: 4, r: 4, t: 6, b: 6 } : { l: 36, r: 40, t: 14, b: 30 };
  const svg = el('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, style: `height:${H}px`, role: 'img',
    'aria-label': labels ? `Evolução da pontuação em ${rounds} épocas` : `Evolução da pontuação em ${rounds} jornadas` }, container);
  if (!rounds) return;
  const all = players.flatMap((p) => series[p.id]);
  const max = Math.max(10, ...all) * 1.08, min = 0;
  const x = (i) => pad.l + (rounds === 1 ? (W - pad.l - pad.r) / 2 : (i / (rounds - 1)) * (W - pad.l - pad.r));
  const y = (v) => pad.t + (1 - (v - min) / (max - min)) * (H - pad.t - pad.b);

  if (!compact) {
    const step = max > 1000 ? 200 : max > 400 ? 100 : max > 150 ? 50 : max > 60 ? 20 : 10;
    for (let v = 0; v <= max; v += step) {
      el('line', { x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v), class: v === 0 ? 'axis' : 'grid' }, svg);
      el('text', { x: pad.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, svg).textContent = v;
    }
    const every = Math.max(1, Math.ceil(rounds / Math.max(4, Math.floor((W - pad.l - pad.r) / 34))));
    for (let i = 0; i < rounds; i += every) el('text', { x: x(i), y: H - 10, 'text-anchor': 'middle' }, svg).textContent = labels ? labels[i] : i + 1;
  }

  // faixa entre as duas linhas, com a cor de quem vai à frente
  if (players.length === 2) {
    const [a, b] = players.map((p) => series[p.id]);
    for (let i = 0; i < rounds - 1; i++) {
      const leader = (a[i] + a[i + 1]) <= (b[i] + b[i + 1]) ? players[0] : players[1];
      el('polygon', {
        points: `${x(i)},${y(a[i])} ${x(i + 1)},${y(a[i + 1])} ${x(i + 1)},${y(b[i + 1])} ${x(i)},${y(b[i])}`,
        fill: leader.color, opacity: compact ? 0.16 : 0.14,
      }, svg);
    }
  }

  if (selected && !compact) {
    el('rect', { x: x(selected - 1) - 1, y: pad.t, width: 2, height: H - pad.t - pad.b, fill: '#ecefe6', opacity: 0.25 }, svg);
  }

  for (const p of players) {
    const d = series[p.id].map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join(' ');
    el('path', { d, fill: 'none', stroke: p.color, 'stroke-width': compact ? 2.5 : 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
    if (compact) continue;
    const last = series[p.id][rounds - 1];
    el('text', { x: x(rounds - 1) + 8, y: y(last) + 5, class: 'endlbl', style: `fill:${p.color}` }, svg).textContent = last;
    if (selected) {
      el('circle', { cx: x(selected - 1), cy: y(series[p.id][selected - 1]), r: 6.5, fill: p.color, stroke: '#17211c', 'stroke-width': 3 }, svg);
    }
  }
  // afastar etiquetas finais que se sobreponham
  if (!compact) {
    const lbls = [...svg.querySelectorAll('.endlbl')];
    if (lbls.length === 2) {
      const [l1, l2] = lbls, y1 = +l1.getAttribute('y'), y2 = +l2.getAttribute('y');
      if (Math.abs(y1 - y2) < 16) {
        const mid = (y1 + y2) / 2, up = y1 <= y2 ? l1 : l2, dn = up === l1 ? l2 : l1;
        up.setAttribute('y', mid - 8); dn.setAttribute('y', mid + 8);
      }
    }
  }

  if (compact) return;
  const hover = el('rect', { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b, fill: 'transparent', style: 'cursor:pointer' }, svg);
  const idxAt = (ev) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / r.width) * W;
    return Math.max(0, Math.min(rounds - 1, Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (rounds - 1))));
  };
  hover.addEventListener('mousemove', (ev) => {
    const i = idxAt(ev), t = tooltip();
    t.innerHTML = `<b>${labels ? labels[i] : "Jornada " + (i + 1)}</b><br>` + players.map((p) => `<span style="color:${p.color}">■</span> ${p.name}: <b>${series[p.id][i]}</b>`).join('<br>');
    t.style.display = 'block';
    const left = Math.min(ev.clientX + 14, window.innerWidth - t.offsetWidth - 8);
    t.style.left = left + 'px'; t.style.top = ev.clientY + 14 + 'px';
  });
  hover.addEventListener('mouseleave', () => (tooltip().style.display = 'none'));
  hover.addEventListener('click', (ev) => { tooltip().style.display = 'none'; onSelect && onSelect(idxAt(ev) + 1); });
}

// Gráfico de vantagem: valores positivos = jogador A à frente, negativos = jogador B.
// points: [{ v, label, group }]; groups: [{ label, start, end }] para separar as épocas.
export function leadChart(container, { a, b, points, groups = [], onSelect, height = 280 }) {
  container.innerHTML = '';
  const W = container.clientWidth || 800, H = height, n = points.length;
  const pad = { l: 40, r: 16, t: 16, b: 34 };
  const svg = el('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, style: `height:${H}px`, role: 'img', 'aria-label': 'Vantagem acumulada ao longo das épocas' }, container);
  if (!n) return;
  const m = Math.max(10, ...points.map((p) => Math.abs(p.v))) * 1.15;
  const x = (i) => pad.l + (n === 1 ? 0 : (i / (n - 1)) * (W - pad.l - pad.r));
  const y = (v) => pad.t + (1 - (v + m) / (2 * m)) * (H - pad.t - pad.b);
  const step = m > 60 ? 20 : m > 25 ? 10 : 5;
  for (let v = -Math.floor(m / step) * step; v <= m; v += step) {
    el('line', { x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v), class: v === 0 ? 'axis' : 'grid' }, svg);
    el('text', { x: pad.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, svg).textContent = Math.abs(v);
  }
  // faixas das épocas
  groups.forEach((g, gi) => {
    if (gi % 2) el('rect', { x: x(g.start), y: pad.t, width: x(g.end) - x(g.start), height: H - pad.t - pad.b, fill: '#ecefe6', opacity: 0.03 }, svg);
    if (gi) el('line', { x1: x(g.start), x2: x(g.start), y1: pad.t, y2: H - pad.b, stroke: '#ecefe6', 'stroke-opacity': 0.12 }, svg);
    el('text', { x: (x(g.start) + x(g.end)) / 2, y: H - 12, 'text-anchor': 'middle' }, svg).textContent = g.label;
  });
  // áreas com a cor de quem vai à frente
  const defs = el('defs', {}, svg);
  const clipA = el('clipPath', { id: 'clipA' }, defs); el('rect', { x: 0, y: 0, width: W, height: y(0) }, clipA);
  const clipB = el('clipPath', { id: 'clipB' }, defs); el('rect', { x: 0, y: y(0), width: W, height: H }, clipB);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.v)}`).join(' ');
  const area = `${line} L${x(n - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  el('path', { d: area, fill: a.color, opacity: 0.28, 'clip-path': 'url(#clipA)' }, svg);
  el('path', { d: area, fill: b.color, opacity: 0.28, 'clip-path': 'url(#clipB)' }, svg);
  el('path', { d: line, fill: 'none', stroke: a.color, 'stroke-width': 2.5, 'clip-path': 'url(#clipA)', 'stroke-linejoin': 'round' }, svg);
  el('path', { d: line, fill: 'none', stroke: b.color, 'stroke-width': 2.5, 'clip-path': 'url(#clipB)', 'stroke-linejoin': 'round' }, svg);
  el('text', { x: pad.l + 6, y: pad.t + 14, style: `fill:${a.color};font-weight:700` }, svg).textContent = `${a.name} à frente`;
  el('text', { x: pad.l + 6, y: H - pad.b - 8, style: `fill:${b.color};font-weight:700` }, svg).textContent = `${b.name} à frente`;
  const last = points[n - 1];
  el('circle', { cx: x(n - 1), cy: y(last.v), r: 5, fill: last.v >= 0 ? a.color : b.color, stroke: '#17211c', 'stroke-width': 2 }, svg);

  const hover = el('rect', { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b, fill: 'transparent', style: 'cursor:pointer' }, svg);
  const mark = el('line', { y1: pad.t, y2: H - pad.b, stroke: '#ecefe6', 'stroke-opacity': 0, 'pointer-events': 'none' }, svg);
  const idxAt = (ev) => { const r = svg.getBoundingClientRect(); const px = ((ev.clientX - r.left) / r.width) * W; return Math.max(0, Math.min(n - 1, Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (n - 1)))); };
  hover.addEventListener('mousemove', (ev) => {
    const i = idxAt(ev), p = points[i], t = tooltip();
    mark.setAttribute('x1', x(i)); mark.setAttribute('x2', x(i)); mark.setAttribute('stroke-opacity', 0.4);
    const who = p.v === 0 ? 'Empatados' : `${p.v > 0 ? a.name : b.name} à frente por <b>${Math.abs(p.v)}</b>`;
    t.innerHTML = `<b>${p.label}</b><br>${who}`;
    t.style.display = 'block';
    t.style.left = Math.min(ev.clientX + 14, window.innerWidth - t.offsetWidth - 8) + 'px'; t.style.top = ev.clientY + 14 + 'px';
  });
  hover.addEventListener('mouseleave', () => { tooltip().style.display = 'none'; mark.setAttribute('stroke-opacity', 0); });
  hover.addEventListener('click', (ev) => { tooltip().style.display = 'none'; onSelect && onSelect(points[idxAt(ev)].group); });
}
