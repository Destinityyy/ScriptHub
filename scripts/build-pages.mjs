// Cloudflare Pages build: generates Supabase config, then assembles dist/
// with only the files the static site needs (keeps node_modules,
// supabase/, tests/ and tooling out of the Pages upload).
import { execSync } from 'child_process';
import { cpSync, existsSync, mkdirSync, rmSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const dist = join(root, 'dist');

execSync('node scripts/generate-config.mjs', { cwd: root, stdio: 'inherit' });

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const files = ['index.html', 'Ads.txt', 'robots.txt', 'sitemap.xml'];
for (const file of files) {
  const src = join(root, file);
  if (existsSync(src)) cpSync(src, join(dist, file));
}

for (const dir of ['src', 'novaauth', 'public']) {
  const src = join(root, dir);
  if (existsSync(src)) cpSync(src, join(dist, dir), { recursive: true });
}

console.log(`Pages output ready at: ${dist}`);
