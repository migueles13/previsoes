// Mete as previsões do Excel bwin_premier_26_27.xlsx na época 2026-27 (a app tem de estar a correr).
// Corre com: node tools/seed-2026-27.js
const PT = {
  porto: 'Porto', sporting: 'Sp Lisbon', benfica: 'Benfica', braga: 'Sp Braga', guimas: 'Guimaraes',
  famalicao: 'Famalicao', moreirense: 'Moreirense', arouca: 'Arouca', alverca: 'Alverca', estoril: 'Estoril',
  'gil vicente': 'Gil Vicente', 'rio ave': 'Rio Ave', 'santa clara': 'Santa Clara', maritimo: 'Maritimo',
  amadora: 'Estrela', nacional: 'Nacional', 'casa pia': 'Casa Pia', academico: 'Academico Viseu',
};
const EN = {
  arsenal: 'Arsenal', united: 'Man United', liverpool: 'Liverpool', villa: 'Aston Villa', city: 'Man City',
  chelsea: 'Chelsea', brighton: 'Brighton', spurs: 'Tottenham', brentford: 'Brentford', newcastle: 'Newcastle',
  everton: 'Everton', sunderland: 'Sunderland', bornem: 'Bournemouth', convetry: 'Coventry', leeds: 'Leeds',
  fulham: 'Fulham', forest: "Nott'm Forest", palace: 'Crystal Palace', ipswich: 'Ipswich', hull: 'Hull',
};
const map = (dict, list) => list.split(',').map((s) => {
  const id = dict[s.trim()];
  if (!id) throw new Error('Equipa desconhecida: ' + s);
  return id;
});

const leagues = {
  pt: {
    predictions: {
      vicente: map(PT, 'porto,sporting,benfica,braga,famalicao,moreirense,arouca,alverca,estoril,guimas,gil vicente,rio ave,santa clara,maritimo,amadora,nacional,casa pia,academico'),
      migas: map(PT, 'sporting,porto,benfica,braga,guimas,gil vicente,maritimo,famalicao,santa clara,arouca,estoril,alverca,nacional,moreirense,rio ave,academico,casa pia,amadora'),
    },
    cups: [
      { name: 'Taça de Portugal', winner: null, picks: { vicente: 'Sp Lisbon', migas: 'Porto' } },
      { name: 'Taça da Liga', winner: null, picks: { vicente: 'Benfica', migas: 'Benfica' } },
    ],
    scorer: { winner: null, picks: { vicente: 'Pavlidis', migas: 'Pavlidis' } },
  },
  en: {
    predictions: {
      vicente: map(EN, 'arsenal,united,liverpool,villa,city,chelsea,brighton,spurs,brentford,newcastle,everton,sunderland,bornem,convetry,leeds,fulham,forest,palace,ipswich,hull'),
      migas: map(EN, 'arsenal,city,united,chelsea,newcastle,villa,liverpool,spurs,brighton,palace,sunderland,bornem,leeds,everton,ipswich,fulham,convetry,brentford,forest,hull'),
    },
    cups: [
      { name: 'FA Cup', winner: null, picks: { vicente: 'Man United', migas: 'Chelsea' } },
      { name: 'Carabao Cup', winner: null, picks: { vicente: 'Aston Villa', migas: 'Arsenal' } },
    ],
    scorer: { winner: null, picks: { vicente: 'Haaland', migas: 'Haaland' } },
  },
};

for (const [lg, l] of Object.entries(leagues)) {
  for (const [p, list] of Object.entries(l.predictions)) {
    if (new Set(list).size !== list.length) throw new Error(`${lg}/${p}: equipas repetidas`);
  }
}
const res = await fetch('http://localhost:5173/api/seasons/2026-27', {
  method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ leagues }),
});
if (!res.ok) throw new Error(await res.text());
console.log('Previsões 26/27 gravadas.');
