import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = join(__dirname, '../.env.local');
const configDir = join(__dirname, '../src/utils/supabase');
const configPath = join(configDir, 'config.js');

let supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
let supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_ANON_KEY;

// Parse .env.local if it exists
try {
  const envContent = readFileSync(envPath, 'utf8');
  const lines = envContent.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const parts = trimmed.split('=');
    if (parts.length >= 2) {
      const key = parts[0].trim();
      const val = parts.slice(1).join('=').trim().replace(/^['"]|['"]$/g, '');
      if (key === 'NEXT_PUBLIC_SUPABASE_URL') {
        supabaseUrl = supabaseUrl || val;
      } else if (key === 'SUPABASE_URL') {
        supabaseUrl = supabaseUrl || val;
      } else if (key === 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY') {
        supabaseKey = supabaseKey || val;
      } else if (key === 'NEXT_PUBLIC_SUPABASE_ANON_KEY') {
        supabaseKey = supabaseKey || val;
      } else if (key === 'SUPABASE_PUBLISHABLE_KEY') {
        supabaseKey = supabaseKey || val;
      } else if (key === 'SUPABASE_ANON_KEY') {
        supabaseKey = supabaseKey || val;
      }
    }
  }
} catch (err) {
  console.log('.env.local not read or not found. Falling back to process.env.');
}

// Fall back to wrangler.jsonc vars so Cloudflare Pages builds work even
// when dashboard environment variables are not yet set.
if (!supabaseUrl || !supabaseKey) {
  try {
    const wranglerRaw = readFileSync(join(__dirname, '../wrangler.jsonc'), 'utf8');
    const wranglerVars = JSON.parse(wranglerRaw).vars || {};
    supabaseUrl = supabaseUrl || wranglerVars.NEXT_PUBLIC_SUPABASE_URL || wranglerVars.SUPABASE_URL;
    supabaseKey =
      supabaseKey ||
      wranglerVars.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      wranglerVars.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      wranglerVars.SUPABASE_PUBLISHABLE_KEY ||
      wranglerVars.SUPABASE_ANON_KEY;
    if (supabaseUrl && supabaseKey) console.log('Using Supabase config from wrangler.jsonc vars.');
  } catch {}
}

if (!supabaseUrl || !supabaseKey) {
  console.warn('WARNING: SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY is missing!');
  // Fallbacks if not set to prevent syntax errors
  supabaseUrl = supabaseUrl || '';
  supabaseKey = supabaseKey || '';
}

try {
  mkdirSync(configDir, { recursive: true });
  const configContent = `export const supabaseUrl = '${supabaseUrl}';\nexport const supabaseKey = '${supabaseKey}';\n`;
  writeFileSync(configPath, configContent, 'utf8');
  console.log(`Successfully generated config.js at: ${configPath}`);
} catch (err) {
  console.error('Failed to write config.js:', err.message);
  process.exit(1);
}
