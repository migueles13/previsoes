// Cria data/seasons/2025-26.json a partir das previsões do Excel bwin_premier_25_26.xlsx
// e dos resultados em data/raw. Corre com: node tools/seed-2025-26.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv } from '../lib/matches.js';
import { assignRounds, maxRound, standingsAt, scorePrediction } from '../public/js/engine.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const csv = (f) => parseCsv(fs.readFileSync(path.join(root, 'data/raw', f), 'utf8'));

const PT = {
  benfica: 'Benfica', sporting: 'Sp Lisbon', porto: 'Porto', braga: 'Sp Braga', guimas: 'Guimaraes',
  estoril: 'Estoril', famalicao: 'Famalicao', 'casa pia': 'Casa Pia', 'rio ave': 'Rio Ave', arouca: 'Arouca',
  'gil vicente': 'Gil Vicente', 'santa clara': 'Santa Clara', moreirense: 'Moreirense', nacional: 'Nacional',
  alverca: 'Alverca', avs: 'AVS', amadora: 'Estrela', tondela: 'Tondela',
};
const EN = {
  liverpool: 'Liverpool', chelsea: 'Chelsea', arsenal: 'Arsenal', city: 'Man City', spurs: 'Tottenham',
  villa: 'Aston Villa', newcastle: 'Newcastle', united: 'Man United', fulham: 'Fulham', brighton: 'Brighton',
  palace: 'Crystal Palace', 'west ham': 'West Ham', forest: "Nott'm Forest", brentford: 'Brentford',
  bornem: 'Bournemouth', everton: 'Everton', wolves: 'Wolves', burnley: 'Burnley', leeds: 'Leeds', sunderland: 'Sunderland',
};
const map = (dict, list) => list.split(',').map((s) => {
  const id = dict[s.trim()];
  if (!id) throw new Error('Equipa desconhecida: ' + s);
  return id;
});

const pred = {
  pt: {
    vicente: map(PT, 'benfica,sporting,porto,braga,guimas,estoril,famalicao,casa pia,rio ave,arouca,gil vicente,santa clara,moreirense,nacional,alverca,avs,amadora,tondela'),
    migas: map(PT, 'porto,sporting,benfica,braga,guimas,estoril,famalicao,santa clara,alverca,nacional,tondela,moreirense,gil vicente,arouca,avs,rio ave,casa pia,amadora'),
  },
  en: {
    vicente: map(EN, 'liverpool,chelsea,arsenal,city,spurs,villa,newcastle,united,fulham,brighton,palace,west ham,forest,brentford,bornem,everton,wolves,burnley,leeds,sunderland'),
    migas: map(EN, 'arsenal,liverpool,city,chelsea,united,spurs,newcastle,villa,brighton,west ham,palace,fulham,leeds,brentford,everton,forest,sunderland,bornem,wolves,burnley'),
  },
};

// Posições finais registadas no Excel (para validar o cálculo a partir dos jogos)
const excelFinal = {
  pt: { sporting: 2, porto: 1, benfica: 3, braga: 4, guimas: 9, famalicao: 5, amadora: 15, nacional: 14, arouca: 8, alverca: 11, 'santa clara': 13, 'rio ave': 12, moreirense: 7, 'gil vicente': 6, avs: 18, estoril: 10, 'casa pia': 16, tondela: 17 },
  en: { arsenal: 1, liverpool: 5, city: 2, chelsea: 10, united: 3, spurs: 17, newcastle: 12, villa: 4, fulham: 11, 'west ham': 18, palace: 15, brighton: 8, burnley: 19, bornem: 6, everton: 13, sunderland: 7, brentford: 9, wolves: 20, forest: 16, leeds: 14 },
};

const season = {
  id: '2025-26',
  label: '2025/26',
  cupBonus: -2,
  players: [
    { id: 'vicente', name: 'Vicente', color: '#38bdf8' },
    { id: 'migas', name: 'Migas', color: '#facc15' },
  ],
  leagues: {},
};

for (const [lg, file, dict] of [['pt', '2526_P1.csv', PT], ['en', '2526_E0.csv', EN]]) {
  const matches = csv(file);
  const teams = [...new Set(matches.flatMap((m) => [m.home, m.away]))].sort();
  const rounded = assignRounds(matches);
  const final = standingsAt(teams, rounded, maxRound(rounded), lg === 'pt' ? 'h2h' : 'gd');
  let mismatches = 0;
  for (const [k, pos] of Object.entries(excelFinal[lg])) {
    const row = final.find((r) => r.id === dict[k]);
    if (row.pos !== pos) { mismatches++; console.log(`  [${lg}] ${k}: Excel ${pos}, calculado ${row.pos} (${row.pts} pts)`); }
  }
  console.log(`${lg}: ${matches.length} jogos, ${maxRound(rounded)} jornadas, diferenças face ao Excel: ${mismatches}`);
  for (const p of ['vicente', 'migas']) console.log(`   ${p}: ${scorePrediction(pred[lg][p], final).total}`);
  season.leagues[lg] = {
    teams,
    matches,
    predictions: pred[lg],
    // Vencedores reais: só o da FA Cup é dedutível do Excel (Migas teve -2 por acertar no City)
    cups: lg === 'pt'
      ? [
          { name: 'Taça de Portugal', winner: null, picks: { vicente: 'Porto', migas: 'Sp Braga' } },
          { name: 'Taça da Liga', winner: null, picks: { vicente: 'Sp Braga', migas: 'Benfica' } },
        ]
      : [
          { name: 'FA Cup', winner: 'Man City', picks: { vicente: 'Man United', migas: 'Man City' } },
          { name: 'Carabao Cup', winner: null, picks: { vicente: 'Aston Villa', migas: 'Liverpool' } },
        ],
    updatedAt: new Date().toISOString(),
  };
}

fs.mkdirSync(path.join(root, 'data/seasons'), { recursive: true });
fs.writeFileSync(path.join(root, 'data/seasons/2025-26.json'), JSON.stringify(season, null, 1));
console.log('Gravado data/seasons/2025-26.json');
