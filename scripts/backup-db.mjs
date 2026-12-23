import fs from 'node:fs';
import path from 'node:path';

const dbPath = process.env.DB_PATH || path.resolve('data/roms.db');
const outDir = process.env.BACKUP_DIR || path.resolve('backups');
fs.mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const base = path.basename(dbPath, path.extname(dbPath));
const dest = path.join(outDir, `${base}-${stamp}.db`);
fs.copyFileSync(dbPath, dest);
for (const suffix of ['-wal', '-shm']) {
  if (fs.existsSync(dbPath + suffix)) fs.copyFileSync(dbPath + suffix, dest + suffix);
}
console.log(dest);
