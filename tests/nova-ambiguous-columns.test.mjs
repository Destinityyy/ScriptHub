import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';

// Guards against the recurring "column reference ... is ambiguous" (Postgres
// 42702) incidents. Root cause pattern: a plpgsql RPC uses RETURNS TABLE OUT
// params with the same names as table columns (loader_enabled, email, role,
// id, ...) and then references the column WITHOUT a table alias, so Postgres
// cannot tell the column from the OUT param.
//
// Convention enforced: every table reference gets an alias and every column
// reference is qualified (p./s./m./prof./...), plus `#variable_conflict
// use_column` as a fail-safe.

const migrationsDir = new URL('../supabase/migrations/', import.meta.url);
const files = (await readdir(migrationsDir)).filter(f => f.endsWith('.sql')).sort();

let allSql = '';
for (const f of files) allSql += `\n-- FILE:${f}\n` + await readFile(new URL(f, migrationsDir), 'utf8');

// Split into function blocks; keep the LAST definition per function name
// (migrations replay in order, so last-writer-wins is the live definition).
function lastDefinitions(sql) {
  const starts = [...sql.matchAll(/create\s+(?:or\s+replace\s+)?function\s+([\w.]+)\s*\(/gi)];
  const byName = new Map();
  for (let i = 0; i < starts.length; i++) {
    const name = starts[i][1].toLowerCase();
    const begin = starts[i].index;
    const end = i + 1 < starts.length ? starts[i + 1].index : sql.length;
    byName.set(name, sql.slice(begin, end));
  }
  return byName;
}

const live = lastDefinitions(allSql);
const get = name => {
  const body = live.get(name.toLowerCase());
  assert.ok(body, `live definition of ${name} not found`);
  return body;
};

function outParams(block) {
  const m = block.match(/returns\s+table\s*\(/i);
  assert.ok(m, 'RETURNS TABLE header not found');
  let depth = 0;
  let start = -1;
  for (let i = m.index; i < block.length; i++) {
    if (block[i] === '(') {
      if (depth === 0) start = i;
      depth++;
    } else if (block[i] === ')') {
      depth--;
      if (depth === 0) {
        const cols = block.slice(start + 1, i).split(',').map(c => c.trim()).filter(Boolean);
        return cols.map(c => c.replace(/^"|"$/g, '').split(/\s+/)[0].replace(/^"|"$/g, '').toLowerCase());
      }
    }
  }
  throw new Error('unbalanced RETURNS TABLE parens');
}

function bodyAfterBegin(block) {
  const m = block.match(/\bas\s+\$\$([\s\S]*)\$\$/i);
  const inner = m ? m[1] : block;
  const b = inner.search(/\bbegin\b/i);
  return b >= 0 ? inner.slice(b) : inner;
}

function stripLiterals(sql) {
  return sql
    .replace(/'(?:''|[^'])*'/g, "''")
    .replace(/--[^\n]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');
}

// INSERT column lists and ON CONFLICT targets are always table columns by
// definition, so they can never be ambiguous. Strip them before scanning.
function stripSafeLists(sql) {
  return stripLiterals(sql)
    .replace(/\binsert\s+into\s+[\w.]+\s*\([^()]*\)/gi, m => m.replace(/\([^()]*\)$/, '(...)'))
    .replace(/\bon\s+conflict\s*\([^()]*\)/gi, 'on conflict (...)');
}

// Find bare (unqualified) uses of OUT-param names inside SQL clauses.
// SET targets (`set <col> = ...`) are always columns, so they are allowed;
// everything else (SELECT list, WHERE/AND/OR/ON, function args, RETURNING,
// ORDER/GROUP BY) must be table-qualified.
function findAmbiguous(block) {
  const outs = outParams(block);
  const code = stripSafeLists(bodyAfterBegin(block));
  const hits = [];
  for (const out of outs) {
    // Skip trivially safe one-letter / keyword-ish? No: check all OUT names.
    const re = new RegExp(
      `(set\\s+${out}\\b\\s*=)|` + // group 1: allowed SET target
      `((?:select|where|and|or|on|using|returning|\\(|,)\\s*${out}\\b(?!\\s*=)(?!\\s*\\())|` + // group 2: bare read, comma-case excludes `, col =` (SET list)
      `((?:where|and|or|on|using)\\s+${out}\\b\\s*=)|` + // group 3: bare comparison (followed by =)
      `((?:order|group)\\s+by\\s+${out}\\b)`, // group 4: bare ordering
      'gi'
    );
    let m;
    while ((m = re.exec(code))) {
      if (m[1]) continue; // SET target: unambiguous, allowed
      const at = m.index + m[0].indexOf(out);
      if (code[at - 1] === '.') continue; // table-qualified: safe
      const snippet = code.slice(Math.max(0, m.index - 40), m.index + m[0].length + 20).replace(/\s+/g, ' ').trim();
      hits.push({ out, snippet });
    }
  }
  return hits;
}

test('live nova_update_project_loader qualifies loader columns (reported bug)', () => {
  const body = get('public.nova_update_project_loader');
  assert.match(body, /loader_enabled\s*=\s*coalesce\(p_enabled,\s*p\.loader_enabled\)/);
  assert.match(body, /loader_killswitch\s*=\s*coalesce\(p_killswitch,\s*p\.loader_killswitch\)/);
  assert.doesNotMatch(body, /coalesce\(p_enabled,\s*loader_enabled\)/);
  assert.doesNotMatch(body, /coalesce\(p_killswitch,\s*loader_killswitch\)/);
  assert.match(body, /#variable_conflict\s+use_column/);
});

test('live nova_update_script_routing qualifies script id lookup', () => {
  const body = get('public.nova_update_script_routing');
  assert.match(body, /from public\.nova_scripts as s where s\.id\s*=\s*p_script_id/);
  assert.match(body, /#variable_conflict\s+use_column/);
});

test('live nova_invite_project_member_by_email qualifies profile columns', () => {
  const body = get('public.nova_invite_project_member_by_email');
  assert.match(body, /prof\.email/);
  assert.match(body, /prof\.display_name/);
  assert.match(body, /lower\(prof\.email\)/);
  assert.match(body, /#variable_conflict\s+use_column/);
});

test('live nova_update_project_member_role qualifies role lookups', () => {
  const body = get('public.nova_update_project_member_role');
  assert.match(body, /select m\.role into v_current from public\.nova_project_members as m where/);
  assert.match(body, /m\.role\s*=\s*'OWNER'/);
  assert.match(body, /#variable_conflict\s+use_column/);
});

test('live reward issuance/extension qualify expires_at lookups', () => {
  for (const fn of ['public.nova_service_issue_reward_key', 'public.nova_service_extend_reward_key']) {
    const body = get(fn);
    assert.doesNotMatch(body, /where id=p_visit_id and status='COMPLETED' and expires_at>now\(\)/);
    assert.match(body, /rv\.expires_at>now\(\)/);
    assert.match(body, /#variable_conflict\s+use_column/);
  }
});

test('no live nova_* RPC has bare OUT-param column references', () => {
  const problems = [];
  for (const [name, block] of live) {
    if (!name.startsWith('public.nova_')) continue;
    if (!/returns\s+table/i.test(block)) continue;
    for (const hit of findAmbiguous(block)) problems.push(`${name}: OUT "${hit.out}" <- ...${hit.snippet}...`);
  }
  assert.deepEqual(problems, [], `ambiguous column references found:\n${problems.join('\n')}`);
});
