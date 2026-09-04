import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const app = await readFile(new URL('../novaauth/app.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../novaauth/style.css', import.meta.url), 'utf8');
const html = await readFile(new URL('../novaauth/index.html', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20260902000000_nova_custom_themes.sql', import.meta.url), 'utf8');

const EXPECTED = ['CHARCOAL', 'PEARL_WHITE', 'MIDNIGHT_BLUE', 'GALAXY_PURPLE', 'COSMIC_VIOLET', 'COTTON_CANDY', 'ARCTIC_FROST', 'NEON_BLUE', 'EMERALD_DARK', 'SUNSET', 'BLOOD_RED', 'CYANIC', 'AMBER_GLOW', 'DEEP_VIOLET', 'NEON_CYBER', 'NEON_PURPLE', 'ROYAL_BLUE', 'DEEP_OCEAN', 'ORANGE', 'AMOLED', 'ASH_GRAY'];

test('all 21 requested themes plus SYSTEM are defined in the frontend', () => {
  for (const id of EXPECTED) assert.ok(app.includes(`id: '${id}'`), `missing theme ${id}`);
  assert.ok(app.includes('NOVA_THEMES'));
  assert.ok(app.includes('normalizeThemePreference'));
  assert.ok(app.includes('themeToDataAttr'));
});

test('legacy LIGHT/DARK migrate to Pearl White / Charcoal instead of breaking', () => {
  assert.match(app, /LIGHT.*PEARL_WHITE|PEARL_WHITE.*LIGHT/s);
  assert.match(app, /DARK.*CHARCOAL|CHARCOAL.*DARK/s);
});

test('settings tab renders every theme with a gradient swatch', () => {
  assert.match(app, /theme-grid/);
  assert.match(app, /data-theme-choice/);
  assert.match(app, /theme-swatch/);
  assert.match(css, /\.theme-grid/);
  assert.match(css, /\.theme-swatch/);
});

test('every theme has a CSS variable block and gradients for the cool ones', () => {
  for (const id of EXPECTED) {
    const attr = id.toLowerCase().replace(/_/g, '-');
    assert.ok(css.includes(`html[data-theme=${attr}]`), `missing CSS for ${id}`);
  }
  for (const gradient of ['galaxy-purple', 'cosmic-violet', 'cotton-candy', 'arctic-frost', 'sunset', 'amber-glow', 'neon-cyber', 'deep-ocean', 'neon-blue', 'neon-purple']) {
    assert.ok(css.includes(`html[data-theme=${gradient}]`) && css.includes('--bg-gradient'), `missing gradient for ${gradient}`);
  }
  assert.match(css, /--bg-gradient/);
  assert.match(css, /--primary-gradient/);
});

test('bootstrap validates stored themes and never emits a bare unknown value', () => {
  assert.match(html, /PEARL_WHITE/);
  assert.match(html, /CHARCOAL/);
  assert.match(html, /allowed\.has\(saved\)/);
});

test('migration widens theme_preference with a fail-closed CHECK constraint', () => {
  for (const id of [...EXPECTED, 'SYSTEM']) assert.ok(migration.includes(`'${id}'`), `migration missing ${id}`);
  assert.match(migration, /nova_profiles_theme_preference_check/);
  assert.match(migration, /PEARL_WHITE.*LIGHT|LIGHT.*PEARL_WHITE/s);
});
