// Cria as épocas 2021-22 a 2024-25 a partir dos Excels (pastas 21_22 ... 24_25) e dos resultados em data/raw.
// Valida as posições reais e os totais contra o que está nas folhas. Corre com: node tools/seed-history.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readXlsx } from './xlsx.js';
import { parseCsv } from '../lib/matches.js';
import { assignRounds, maxRound, standingsAt, scorePrediction, cupBonus, TIEBREAK } from '../public/js/engine.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const project = path.join(root, '..');

const PT = {
  benfas: 'Benfica', benfica: 'Benfica', porto: 'Porto', sporting: 'Sp Lisbon', braga: 'Sp Braga', guimas: 'Guimaraes',
  'st clara': 'Santa Clara', 'santa clara': 'Santa Clara', morei: 'Moreirense', moreirense: 'Moreirense', pacos: 'Pacos Ferreira',
  'paços': 'Pacos Ferreira', tondela: 'Tondela', portimonense: 'Portimonense', estoril: 'Estoril', 'b sad': 'Belenenses',
  gil: 'Gil Vicente', 'gil vicente': 'Gil Vicente', marit: 'Maritimo', maritimo: 'Maritimo', famal: 'Famalicao', famalicao: 'Famalicao',
  boav: 'Boavista', boavista: 'Boavista', arou: 'Arouca', arouca: 'Arouca', viz: 'Vizela', vizela: 'Vizela', chaves: 'Chaves',
  'casa pia': 'Casa Pia', 'rio ave': 'Rio Ave', amadora: 'Estrela', farense: 'Farense', nacional: 'Nacional', avs: 'AVS',
};
const EN = {
  city: 'Man City', chelsea: 'Chelsea', united: 'Man United', liver: 'Liverpool', liverp: 'Liverpool', liverpool: 'Liverpool',
  leic: 'Leicester', leicester: 'Leicester', arse: 'Arsenal', arsenal: 'Arsenal', spurs: 'Tottenham', ham: 'West Ham', 'west ham': 'West Ham',
  villa: 'Aston Villa', leeds: 'Leeds', evert: 'Everton', everton: 'Everton', wolves: 'Wolves', newc: 'Newcastle', newcas: 'Newcastle',
  newcastle: 'Newcastle', bright: 'Brighton', brigton: 'Brighton', brighton: 'Brighton', norw: 'Norwich', burn: 'Burnley', burnley: 'Burnley',
  palace: 'Crystal Palace', brent: 'Brentford', brentford: 'Brentford', south: 'Southampton', southam: 'Southampton',
  southampton: 'Southampton', watf: 'Watford', forest: "Nott'm Forest", fulham: 'Fulham', bornem: 'Bournemouth', luton: 'Luton',
  sheffield: 'Sheffield United', shefield: 'Sheffield United', ipsiwch: 'Ipswich',
};

// Vencedores reais das taças
const WINNERS = {
  '2021-22': { pt: ['Porto', 'Sp Lisbon'], en: ['Liverpool', 'Liverpool'] },
  '2022-23': { pt: ['Porto', 'Porto'], en: ['Man City', 'Man United'] },
  '2023-24': { pt: ['Porto', 'Sp Braga'], en: ['Man United', 'Liverpool'] },
  '2024-25': { pt: ['Sp Lisbon', 'Benfica'], en: ['Crystal Palace', 'Newcastle'] },
};
// Pontos retirados por castigo (jornada a partir da qual contam)
const ADJUST = {
  '2023-24': { en: [
    { team: 'Everton', pts: -10, round: 13, note: 'castigo de 10 pontos (nov. 2023)' },
    { team: 'Everton', pts: 4, round: 27, note: 'castigo reduzido para 6 pontos (fev. 2024)' },
    { team: "Nott'm Forest", pts: -4, round: 30, note: 'castigo de 4 pontos (mar. 2024)' },
    { team: 'Everton', pts: -2, round: 33, note: 'segundo castigo de 2 pontos (abr. 2024)' },
  ] },
};
const CUPS = { pt: ['Taça de Portugal', 'Taça da Liga'], en: ['FA Cup', 'Carabao Cup'] };
const PLAYERS = [{ id: 'vicente', name: 'Vicente', color: '#38bdf8' }, { id: 'migas', name: 'Migas', color: '#facc15' }];

const col = (c, d) => String.fromCharCode(c.charCodeAt(0) + d);

function readSheet(cells, dict) {
  const isNew = Object.values(cells).some((x) => x.v === 'PREVISAO');
  // colunas: [posição, equipa, real/erro] para cada jogador
  const blocks = isNew ? [['B', 'C', 'D'], ['G', 'H', 'I']] : [['B', 'C', 'D'], ['F', 'G', 'H']];
  const res = { pred: { vicente: [], migas: [] }, real: {}, cups: { vicente: [], migas: [] }, excelBonus: { vicente: 0, migas: 0 } };
  const rows = [...new Set(Object.keys(cells).map((k) => +k.replace(/[A-Z]+/, '')))].sort((a, b) => a - b);
  for (const r of rows) {
    PLAYERS.forEach((p, i) => {
      const [cp, ct, cr] = blocks[i];
      const pos = cells[cp + r]?.v, name = cells[ct + r]?.v;
      if (typeof pos === 'number' && typeof name === 'string') {
        const id = dict[name.trim().toLowerCase()];
        if (!id) throw new Error('Equipa desconhecida no Excel: ' + name);
        res.pred[p.id][pos - 1] = id;
        const real = isNew ? cells[cr + r]?.v : Number(cells[cr + r]?.f?.match(/ABS\((\d+)-/)?.[1]);
        if (real) res.real[id] = real;
      }
      if (/^taça/i.test(String(pos || ''))) {
        const cupIdx = /liga/i.test(pos) ? 1 : 0;
        res.cups[p.id][cupIdx] = dict[String(name || '').trim().toLowerCase()] || null;
        const bonusCell = isNew ? col(cr, 1) : cr;
        res.excelBonus[p.id] += Number(cells[bonusCell + r]?.v || 0);
      }
    });
  }
  return res;
}

const summary = [];
for (const [folder, code, id] of [['21_22', '2122', '2021-22'], ['22_23', '2223', '2022-23'], ['23_24', '2324', '2023-24'], ['24_25', '2425', '2024-25']]) {
  const book = readXlsx(path.join(project, folder, `bwin_premier_${folder}.xlsx`));
  const season = { id, label: id.replace('-', '/'), cupBonus: -2, players: PLAYERS, leagues: {} };
  const line = [id];
  for (const [lg, sheet, file, dict] of [['pt', 'Portugal', 'P1', PT], ['en', 'Ingerland', 'E0', EN]]) {
    const x = readSheet(book[sheet], dict);
    const matches = parseCsv(fs.readFileSync(path.join(root, 'data/raw', `${code}_${file}.csv`), 'utf8'));
    const teams = [...new Set(matches.flatMap((m) => [m.home, m.away]))].sort();
    const rounded = assignRounds(matches);
    const adjustments = ADJUST[id]?.[lg] || [];
    const final = standingsAt(teams, rounded, maxRound(rounded), TIEBREAK[lg], adjustments);
    for (const [tid, pos] of Object.entries(x.real)) {
      const row = final.find((r) => r.id === tid);
      if (!row) throw new Error(`${id} ${lg}: ${tid} não está nos resultados`);
      if (row.pos !== pos) console.log(`  [${id} ${lg}] ${tid}: Excel ${pos}.º, calculado ${row.pos}.º (${row.pts} pts)`);
    }
    for (const p of PLAYERS) if (x.pred[p.id].length !== teams.length || x.pred[p.id].some((t) => !teams.includes(t))) throw new Error(`${id} ${lg}: previsão incompleta de ${p.id}`);
    const league = {
      teams, matches,
      ...(adjustments.length ? { adjustments } : {}),
      predictions: x.pred,
      cups: CUPS[lg].map((name, i) => ({ name, winner: WINNERS[id][lg][i], picks: { vicente: x.cups.vicente[i] || null, migas: x.cups.migas[i] || null } })),
      updatedAt: new Date().toISOString(),
    };
    season.leagues[lg] = league;
    for (const p of PLAYERS) {
      const score = scorePrediction(x.pred[p.id], final).total, bonus = cupBonus(league, p.id, -2);
      const excel = scorePrediction(x.pred[p.id], Object.entries(x.real).map(([tid, pos]) => ({ id: tid, pos }))).total + x.excelBonus[p.id];
      line.push(`${lg} ${p.id} ${score + bonus} (Excel ${excel}${bonus !== x.excelBonus[p.id] ? `, taças app ${bonus} vs Excel ${x.excelBonus[p.id]}` : ''})`);
    }
  }
  fs.writeFileSync(path.join(root, 'data/seasons', `${id}.json`), JSON.stringify(season, null, 1));
  summary.push(line.join(' | '));
}
console.log(summary.join('\n'));
