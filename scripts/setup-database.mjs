#!/usr/bin/env node
/**
 * Applies the ScriptHub schema to Supabase.
 * Requires SUPABASE_ACCESS_TOKEN and SUPABASE_DB_PASSWORD env vars,
 * or run the SQL manually in Dashboard → SQL Editor.
 */
import { readdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { execSync } from 'child_process';

const PROJECT_REF = 'jpyqxpvdssamiizfxmzn';
const __dirname = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(__dirname, '../supabase/migrations');

console.log('ScriptHub database setup');
console.log('Project:', PROJECT_REF);
console.log('SQL migrations:', migrationsDir);
console.log('');
console.log('Option 1 - Supabase Dashboard (recommended):');
console.log('  1. Open https://supabase.com/dashboard/project/' + PROJECT_REF + '/sql/new');
console.log('  2. Run every SQL file in supabase/migrations in filename order');
console.log('  3. Click Run');
console.log('');
console.log('Option 2 - Supabase CLI:');
console.log('  npx supabase login');
console.log('  npx supabase link --project-ref ' + PROJECT_REF);
console.log('  npx supabase db push');

if (process.env.SUPABASE_DB_PASSWORD) {
  try {
    const host = `db.${PROJECT_REF}.supabase.co`;
    const url = `postgresql://postgres:${process.env.SUPABASE_DB_PASSWORD}@${host}:5432/postgres`;
    const files = readdirSync(migrationsDir).filter(file => file.endsWith('.sql')).sort();
    for (const file of files) {
      execSync(`psql "${url}" -f "${join(migrationsDir, file)}"`, { stdio: 'inherit' });
    }
    console.log('Schema applied successfully.');
  } catch (err) {
    console.error('Failed to apply via psql:', err.message);
    process.exit(1);
  }
}
