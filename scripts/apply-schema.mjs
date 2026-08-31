#!/usr/bin/env node
/**
 * Apply ScriptHub schema via Supabase Management API.
 * Set SUPABASE_ACCESS_TOKEN from https://supabase.com/dashboard/account/tokens
 *
 * Usage: SUPABASE_ACCESS_TOKEN=sbp_xxx node scripts/apply-schema.mjs
 */
import { readFileSync, readdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const PROJECT_REF = 'jpyqxpvdssamiizfxmzn';
const token = process.env.SUPABASE_ACCESS_TOKEN;

if (!token) {
  console.error('Missing SUPABASE_ACCESS_TOKEN.');
  console.error('Get one at: https://supabase.com/dashboard/account/tokens');
  console.error('Then run: $env:SUPABASE_ACCESS_TOKEN="sbp_..." ; node scripts/apply-schema.mjs');
  process.exit(1);
}

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), '../supabase/migrations');
const query = readdirSync(migrationsDir)
  .filter(file => file.endsWith('.sql'))
  .sort()
  .map(file => readFileSync(join(migrationsDir, file), 'utf8'))
  .join('\n\n');

const res = await fetch(`https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`, {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({ query })
});

const body = await res.text();
if (!res.ok) {
  console.error('Schema apply failed:', res.status, body);
  process.exit(1);
}

console.log('Schema applied successfully.');
console.log(body.slice(0, 500));
