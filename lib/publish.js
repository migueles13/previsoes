// Envia as previsões gravadas para o GitHub (o site publicado reconstrói-se sozinho a seguir).
// Só faz alguma coisa se esta pasta for um repositório git com "origin" configurado.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

let timer = null, running = false, again = false;
const git = (root, args) => new Promise((resolve) => execFile('git', args, { cwd: root, windowsHide: true }, (err, stdout, stderr) => resolve({ ok: !err, out: (stdout + stderr).trim() })));

export function schedulePublish(root, why = 'Atualiza previsões') {
  if (!fs.existsSync(path.join(root, '.git'))) return;
  clearTimeout(timer);
  timer = setTimeout(() => run(root, why), 3000);
}

async function run(root, why) {
  if (running) { again = true; return; }
  running = true;
  try {
    await git(root, ['add', 'data/seasons', 'data/events', 'data/assets.json']);
    const c = await git(root, ['commit', '-m', why]);
    if (!c.ok && !/nothing to commit|nada a submeter/i.test(c.out)) console.log('[publicar] commit:', c.out);
    await git(root, ['pull', '--rebase', '--autostash']);
    const p = await git(root, ['push']);
    console.log(p.ok ? '[publicar] previsões enviadas para o GitHub' : '[publicar] não consegui enviar: ' + p.out);
  } finally {
    running = false;
    if (again) { again = false; run(root, why); }
  }
}
