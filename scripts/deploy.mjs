/* Загрузка на Cloudflare. Берёт BOT_TOKEN и TMDB_TOKEN из секретов сборки (Settings → Build → Variables and secrets)
   и передаёт их серверу. Значения в журнал не выводятся, временный файл удаляется. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const found = Object.fromEntries(['BOT_TOKEN', 'TMDB_TOKEN'].map(k => [k, (process.env[k] || '').trim()]).filter(([, v]) => v));
console.log('Секреты для сервера:', Object.keys(found).join(', ') || 'в сборке не найдены, остаются прежние');
const dir = mkdtempSync(join(tmpdir(), 'wm-')), file = join(dir, 'secrets.json'), args = ['wrangler', 'deploy', ...process.argv.slice(2)];
let code = 1;
try {
  if (Object.keys(found).length) { writeFileSync(file, JSON.stringify(found), { mode: 0o600 }); args.push('--secrets-file', file); }
  code = spawnSync('npx', args, { stdio: 'inherit' }).status ?? 1;
} finally { rmSync(dir, { recursive: true, force: true }); }
process.exit(code);
