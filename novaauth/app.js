import { APP_BASE_PATH, appPath } from './config.js';
import { getLimit, getPlanDefinition, hasFeature, PLAN_DEFINITIONS } from './entitlements.js';
import { OBFUSCATOR_VERSION, PASS_CATALOG as OBF_PASS_CATALOG, PRESETS, isPresetAvailable, obfuscate } from './obfuscator.js';
import { loaderUrl } from './config.js';
import { createProject, deleteProject, deleteScript, generatePlanKeys, generateScriptKey, getNovaEntitlements, getNovaProfile, getProject, getProjectAnalytics, getProjectWebhooks, getRewardGateway, getScript, getScriptDelivery, getWorkspaceStats, hasSupabaseConfig, linkDiscordIdentity, listMyRedemptions, listPlanKeys, listProjectScriptKeys, listProjectScripts, listProjects, listRewardSteps, listScriptBuilds, listScriptVersions, publishBuild, redeemPlanKey, resendVerification, revokeBuild, rewardAdminOperation, saveRewardGateway, sendPasswordReset, signIn, signInWithDiscord, signUp, sourceOperation, supabase, updatePassword, updateProfilePreferences, updateProject, updateProjectWebhooks, updateScript, updateScriptDelivery, updateScriptKey } from './supabase.js';

const paths = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  folder: '<path d="M3 6.5A2.5 2.5 0 0 1 5.5 4H10l2 2h6.5A2.5 2.5 0 0 1 21 8.5v8A2.5 2.5 0 0 1 18.5 19h-13A2.5 2.5 0 0 1 3 16.5z"/><path d="M3 9h18"/>',
  key: '<circle cx="8" cy="15" r="3"/><path d="m10.2 12.8 8.3-8.3M15 8l2 2M17.5 5.5l2 2"/>',
  wand: '<path d="m15 4 5 5M13 6l5 5M4 20l10-10M3 3l1 3 3 1-3 1-1 3-1-3-3-1 3-1 1-3Z"/>',
  gift: '<path d="M20 12v8H4v-8M2 8h20v4H2zM12 8v12M12 8H7.5a2.5 2.5 0 1 1 2.5-2.5C10 7 12 8 12 8ZM12 8h4.5A2.5 2.5 0 1 0 14 5.5C14 7 12 8 12 8Z"/>',
  discord: '<path d="M8.2 17.1c-1.8-.1-3.4-.7-4.7-1.8-.2-3.4.7-6.6 2.7-9.2 1.5-.7 3-.9 4.5-1l.5 1.1a13 13 0 0 1 5.6 0l.5-1.1c1.5.1 3 .3 4.5 1 2 2.6 2.9 5.8 2.7 9.2-1.3 1.1-2.9 1.7-4.7 1.8l-1.1-1.5c.8-.3 1.5-.8 2.1-1.3-4.3 2-8.9 2-13.2 0 .6.5 1.3 1 2.1 1.3l-1.1 1.5Z"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 5.5v16M8 7h8M8 11h7"/>',
  terminal: '<path d="m4 17 5-5-5-5M12 19h8"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  user: '<circle cx="12" cy="8" r="3"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-1.7 1.7-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56V20h-2.4v-.2A1.7 1.7 0 0 0 11.7 18.2a1.7 1.7 0 0 0-1.88.34l-.06.06-1.7-1.7.06-.06A1.7 1.7 0 0 0 8.46 15a1.7 1.7 0 0 0-1.56-1.03H6v-2.4h.9A1.7 1.7 0 0 0 8.46 10a1.7 1.7 0 0 0-.34-1.88l-.06-.06 1.7-1.7.06.06a1.7 1.7 0 0 0 1.88.34A1.7 1.7 0 0 0 12.73 5.2V5h2.4v.2a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.88-.34l.06-.06 1.7 1.7-.06.06A1.7 1.7 0 0 0 19.4 10c.25.62.85 1.03 1.56 1.03h.04v2.4h-.04A1.7 1.7 0 0 0 19.4 15Z"/>',
  logout: '<path d="M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5M15 16l4-4-4-4M19 12H9"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>',
  shield: '<path d="M12 21s8-3.7 8-10V5l-8-3-8 3v6c0 6.3 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  moon: '<path d="M20.4 15.5A8.5 8.5 0 0 1 8.5 3.6 8.5 8.5 0 1 0 20.4 15.5Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>',
  star: '<path d="m12 3 2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2Z"/>',
  alert: '<path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v4M12 17h.01"/>',
  copy: '<rect x="9" y="9" width="10" height="10" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
};
const icon = (name, size = 18) => `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.grid}</svg>`;
const app = document.querySelector('#nova-app');
const publicRoutes = new Set(['sign-in', 'sign-up', 'forgot-password', 'reset-password', 'verify-email', 'oauth-callback', 'plans']);
const state = { route: 'dashboard', session: null, profile: null, entitlements: null, ready: false, mobileNav: false, accountOpen: false, searchOpen: false, databaseError: null, planKeys: [], redemptions: [], projects: [], workspaceStats: null, currentProject: null, currentScripts: [], currentScript: null, currentVersions: [], currentBuilds: [], currentKeys: [], currentDelivery: null, currentAnalytics: [], currentWebhooks: null, createProjectOpen: false, generatedScriptKey: null, rewardProjectId: null, rewardGateway: null, rewardSteps: [], rewardStepOpen: false, obf: { input: '', output: '', preset: 'luraph', busy: false, error: '', manifest: null, seed: '', sendProjectId: '', opts: null } };

const escapeHtml = (value = '') => String(value).replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char]);
const initials = (value = '') => String(value).trim().split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase() || 'N';
const formatDate = value => value ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value)) : 'Lifetime';
const formatPlan = value => getPlanDefinition(value).label;
const currentRoute = () => { const raw = window.location.pathname.replace(/^\/+|\/+$/g, ''); const root = APP_BASE_PATH.slice(1); const rest = raw === root ? '' : raw.startsWith(`${root}/`) ? raw.slice(root.length + 1) : ''; return rest === 'oauth/callback' ? 'oauth-callback' : (rest || 'dashboard'); };
const isAdmin = () => state.profile?.role === 'SUPER_ADMIN' && state.profile?.email_verified;
const isPrivate = () => !publicRoutes.has(state.route);

const NOVA_THEMES = Object.freeze([
  { id: 'SYSTEM', label: 'System', desc: 'Match your device', swatch: 'linear-gradient(135deg,#f7f7fb 50%,#171620 50%)', meta: '#f7f7fb', themeIcon: 'grid' },
  { id: 'CHARCOAL', label: 'Charcoal', desc: 'Soft graphite dark', swatch: 'linear-gradient(135deg,#232228,#3a3944)', meta: '#232228', themeIcon: 'moon' },
  { id: 'PEARL_WHITE', label: 'Pearl White', desc: 'Clean luminous light', swatch: 'linear-gradient(135deg,#ffffff,#efeaf7)', meta: '#f7f7fb', themeIcon: 'sun' },
  { id: 'MIDNIGHT_BLUE', label: 'Midnight Blue', desc: 'Deep nocturnal blue', swatch: 'linear-gradient(135deg,#0b1026,#1e2a5a)', meta: '#0b1026', themeIcon: 'moon' },
  { id: 'GALAXY_PURPLE', label: 'Galaxy Purple', desc: 'Violet nebula gradient', swatch: 'linear-gradient(135deg,#2b1055,#7597de 55%,#ff6ad5)', meta: '#2b1055', themeIcon: 'star' },
  { id: 'COSMIC_VIOLET', label: 'Cosmic Violet', desc: 'Electric violet cosmos', swatch: 'linear-gradient(135deg,#3b0764,#7c3aed 55%,#c4b5fd)', meta: '#3b0764', themeIcon: 'star' },
  { id: 'COTTON_CANDY', label: 'Cotton Candy', desc: 'Pastel pink sky', swatch: 'linear-gradient(135deg,#ffb3d9,#b8c6ff 55%,#9ff0e0)', meta: '#ffb3d9', themeIcon: 'sun' },
  { id: 'ARCTIC_FROST', label: 'Arctic Frost', desc: 'Icy glacier gradient', swatch: 'linear-gradient(135deg,#eaf6ff,#bfe3ff 50%,#7fb8f0)', meta: '#eaf6ff', themeIcon: 'sun' },
  { id: 'NEON_BLUE', label: 'NeonBlue', desc: 'Charged cobalt glow', swatch: 'linear-gradient(135deg,#001233,#0466c8 60%,#48cae4)', meta: '#001233', themeIcon: 'moon' },
  { id: 'EMERALD_DARK', label: 'EmeraldDark', desc: 'Deep emerald night', swatch: 'linear-gradient(135deg,#02120c,#065f46 60%,#10b981)', meta: '#02120c', themeIcon: 'moon' },
  { id: 'SUNSET', label: 'Sunset', desc: 'Ember dusk gradient', swatch: 'linear-gradient(135deg,#2d0a31,#ff5e62 52%,#ff9966)', meta: '#2d0a31', themeIcon: 'sun' },
  { id: 'BLOOD_RED', label: 'Blood Red', desc: 'Dark crimson menace', swatch: 'linear-gradient(135deg,#160607,#7f1d1d 60%,#ef4444)', meta: '#160607', themeIcon: 'moon' },
  { id: 'CYANIC', label: 'Cyanic', desc: 'Crisp cyan tide', swatch: 'linear-gradient(135deg,#03252b,#0891b2 60%,#67e8f9)', meta: '#03252b', themeIcon: 'moon' },
  { id: 'AMBER_GLOW', label: 'Amber Glow', desc: 'Molten honey gradient', swatch: 'linear-gradient(135deg,#2a1503,#f59e0b 55%,#fde68a)', meta: '#2a1503', themeIcon: 'sun' },
  { id: 'DEEP_VIOLET', label: 'Deep Violet', desc: 'Velvet ultraviolet', swatch: 'linear-gradient(135deg,#150826,#5b21b6 60%,#8b5cf6)', meta: '#150826', themeIcon: 'moon' },
  { id: 'NEON_CYBER', label: 'Neon Cyber', desc: 'Cyberpunk cyan magenta', swatch: 'linear-gradient(135deg,#05010f,#00f5d4 48%,#ff206e 85%)', meta: '#05010f', themeIcon: 'star' },
  { id: 'NEON_PURPLE', label: 'Neon Purple', desc: 'Laser ultraviolet', swatch: 'linear-gradient(135deg,#0d001f,#7b2ff7 55%,#f107a3)', meta: '#0d001f', themeIcon: 'star' },
  { id: 'ROYAL_BLUE', label: 'Royal Blue', desc: 'Regal sapphire', swatch: 'linear-gradient(135deg,#0a1445,#2743c7 60%,#7aa2ff)', meta: '#0a1445', themeIcon: 'moon' },
  { id: 'DEEP_OCEAN', label: 'Deep Ocean', desc: 'Abyssal teal gradient', swatch: 'linear-gradient(135deg,#010d1a,#0b3b5e 55%,#00c2a8)', meta: '#010d1a', themeIcon: 'moon' },
  { id: 'ORANGE', label: 'Orange', desc: 'Bold solar orange', swatch: 'linear-gradient(135deg,#2a1000,#ea580c 60%,#fdba74)', meta: '#2a1000', themeIcon: 'sun' },
  { id: 'AMOLED', label: 'AMOLED', desc: 'True black battery saver', swatch: 'linear-gradient(135deg,#000000,#0a0a0a)', meta: '#000000', themeIcon: 'moon' },
  { id: 'ASH_GRAY', label: 'Ash Gray', desc: 'Muted volcanic gray', swatch: 'linear-gradient(135deg,#3f3f46,#71717a 60%,#d4d4d8)', meta: '#3f3f46', themeIcon: 'grid' },
]);
const NOVA_THEME_IDS = new Set(NOVA_THEMES.map(t => t.id));
const themeToDataAttr = (id) => String(id || 'SYSTEM').toLowerCase().replace(/_/g, '-');
const themeMetaColor = (id) => (NOVA_THEMES.find(t => t.id === id) || NOVA_THEMES[0]).meta;
const themeLabel = (id) => (NOVA_THEMES.find(t => t.id === id) || NOVA_THEMES[0]).label;
function normalizeThemePreference(value) {
  let id = String(value || 'SYSTEM').toUpperCase().replace(/-/g, '_');
  if (id === 'LIGHT') id = 'PEARL_WHITE';
  if (id === 'DARK') id = 'CHARCOAL';
  return NOVA_THEME_IDS.has(id) ? id : 'SYSTEM';
}
function applyTheme(mode) { const value = normalizeThemePreference(mode); document.documentElement.dataset.theme = themeToDataAttr(value); try { localStorage.setItem('nova-theme', value); } catch {} document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeMetaColor(value)); return value; }
function navigate(route, replace = false) { const clean = String(route || 'dashboard').replace(/^\/+/, ''); (replace ? history.replaceState : history.pushState).call(history, {}, '', appPath(clean)); state.route = clean || 'dashboard'; state.mobileNav = false; state.accountOpen = false; state.searchOpen = false; render(); void hydrateProjectRoute(); }
function toast(message, type = 'success') { document.querySelector('.toast')?.remove(); const el = document.createElement('div'); el.className = `toast ${type}`; el.innerHTML = `${icon(type === 'error' ? 'alert' : 'check', 16)}<span>${escapeHtml(message)}</span>`; document.body.append(el); setTimeout(() => el.remove(), 3400); }
const notice = (message, type = 'error') => `<div class="form-notice ${type}">${icon(type === 'error' ? 'alert' : 'check', 16)}<span>${escapeHtml(message)}</span></div>`;

async function refreshIdentity(sessionOverride) {
  state.databaseError = null;
  if (!hasSupabaseConfig) { state.session = null; state.profile = null; state.entitlements = null; state.ready = true; return; }
  try {
    let session = sessionOverride;
    if (session === undefined) {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      session = data.session;
    }
    state.session = session || null;
    if (!state.session) { state.profile = null; state.entitlements = null; state.redemptions = []; return; }
    state.profile = await getNovaProfile();
    state.entitlements = await getNovaEntitlements();
    state.redemptions = await listMyRedemptions();
    [state.projects, state.workspaceStats] = await Promise.all([listProjects(), getWorkspaceStats()]);
    applyTheme(state.profile.theme_preference);
  } catch (error) {
    state.session = null;
    state.profile = null;
    state.entitlements = null;
    state.redemptions = [];
    state.databaseError = error.message || 'Nova Auth could not load this account.';
  } finally {
    state.ready = true;
  }
}

function brand() { return `<a class="brand" href="${appPath('dashboard')}" data-route="dashboard"><img src="/public/novaauth/logo.png" alt=""/><span>Nova <em>Auth</em></span></a>`; }
function title() { return ({ dashboard: 'Dashboard', projects: 'Projects', keys: 'Keys', obfuscator: 'Obfuscator', rewards: 'Rewards', discord: 'Discord', plans: 'Plans', docs: 'Docs', api: 'API', changelog: 'Changelog', profile: 'Profile', settings: 'Settings', admin: 'Administration', 'admin/plan-keys': 'Plan activation keys' })[state.route] || 'Nova Auth'; }
function sidebar() { const nav = [['Dashboard','grid','dashboard'],['Projects','folder','projects'],['Keys','key','keys'],['Obfuscator','wand','obfuscator'],['Rewards','gift','rewards'],['Discord','discord','discord'],['Plans','star','plans'],['Docs','book','docs'],['API','terminal','api'],['Changelog','clock','changelog']]; return `<aside class="sidebar ${state.mobileNav ? 'is-open' : ''}">${brand()}<nav class="side-nav"><p class="nav-label">Workspace</p>${nav.map(([label,name,route]) => `<button class="side-link ${state.route === route ? 'active' : ''}" data-route="${route}">${icon(name,17)}<span>${label}</span></button>`).join('')}</nav><div class="sidebar-bottom">${isAdmin() ? `<button class="side-link ${state.route.startsWith('admin') ? 'active' : ''}" data-route="admin">${icon('shield',17)}<span>Admin</span></button>` : ''}<button class="side-link" data-route="profile">${icon('user',17)}<span>Profile</span></button><button class="side-link" data-route="settings">${icon('settings',17)}<span>Settings</span></button><button class="side-link" data-action="toggle-theme">${icon('moon',17)}<span>Theme: ${escapeHtml(themeLabel(normalizeThemePreference(state.profile?.theme_preference || localStorage.getItem('nova-theme') || 'SYSTEM')))}</span></button><button class="side-link signout" data-action="sign-out">${icon('logout',17)}<span>Log out</span></button></div></aside>`; }
function topbar() { const p = state.profile; return `<header class="topbar"><button class="mobile-menu" data-action="toggle-nav" aria-label="Toggle navigation">${icon('grid',20)}</button><div class="crumb"><span>Nova Auth</span><b>/</b><strong>${title()}</strong></div><div class="top-actions"><button class="search-trigger" data-action="search">${icon('search',16)}<span>Search workspace</span><kbd>Ctrl K</kbd></button><div class="account-wrap"><button class="account-menu" data-action="account-menu"><span class="avatar">${initials(p.display_name)}</span><span class="account-name">${escapeHtml(p.display_name)}</span>${icon('chevron',14)}</button>${state.accountOpen ? `<div class="account-dropdown"><div class="account-summary"><span class="avatar large">${initials(p.display_name)}</span><span><b>${escapeHtml(p.display_name)}</b><small>${escapeHtml(p.email)}</small></span></div><span class="plan-badge">${formatPlan(p.plan)}</span><button data-route="profile">${icon('user',15)} Profile</button><button data-route="settings">${icon('settings',15)} Settings</button><button data-action="toggle-theme">${icon('moon',15)} Dark mode</button><button data-action="sign-out">${icon('logout',15)} Log out</button></div>` : ''}</div></div></header>`; }
function searchPalette() { const pages=[['Dashboard','dashboard'],['Projects','projects'],['Script keys','keys'],['Protection','obfuscator'],['Rewards','rewards'],['Discord','discord'],['Plans','plans'],['Documentation','docs'],['API','api'],['Changelog','changelog'],['Profile','profile'],['Settings','settings']]; return `<div class="modal-backdrop search-backdrop" data-action="close-search"><section class="search-palette" role="dialog" aria-modal="true" aria-label="Search workspace" onclick="event.stopPropagation()"><div class="search-input">${icon('search',18)}<input id="workspace-search" placeholder="Search pages and projects…" autocomplete="off" autofocus><kbd>Esc</kbd></div><div class="search-results">${pages.map(([label,route])=>`<button data-search-item="${escapeHtml(label.toLowerCase())}" data-route="${route}"><span>${icon(route==='projects'?'folder':route==='keys'?'key':'grid',16)} ${label}</span>${icon('arrow',14)}</button>`).join('')}${state.projects.map(project=>`<button data-search-item="${escapeHtml(project.name.toLowerCase())}" data-route="projects/${project.id}"><span>${icon('folder',16)} ${escapeHtml(project.name)}</span><small>Project</small></button>`).join('')}</div></section></div>`; }
function shell(content) { return `<div class="nova-shell">${sidebar()}<div class="app-shell">${topbar()}<main>${content}</main><footer><span>© 2026 Nova Auth</span><span>Secure delivery for script developers</span></footer></div>${state.searchOpen?searchPalette():''}</div>`; }

function plansPage() { return `<section class="page plans-page"><div class="page-heading"><div><p class="eyebrow">Plan access</p><h1>Generous limits at every stage</h1><p class="subheading">Start free, then activate a larger plan using a Nova Auth activation key.</p></div><button class="button primary" data-route="${state.session ? 'settings' : 'sign-in'}">${state.session ? 'Redeem activation key' : 'Sign in to redeem'}</button></div><div class="pricing-grid">${Object.entries(PLAN_DEFINITIONS).map(([key, plan]) => `<article class="price-card ${key === 'PREMIUM' ? 'featured' : ''}">${key === 'PREMIUM' ? '<span class="featured-label">Most flexible</span>' : ''}<p class="eyebrow">${plan.label}</p><h2>${plan.price}</h2><p class="price-copy">${key === 'FREE' ? 'No activation key required.' : key === 'ENTERPRISE' ? 'Custom limits and workspace controls.' : 'Activated using a Nova Auth activation key.'}</p><ul>${Object.entries(plan.limits).map(([name,value]) => `<li>${icon('check',14)} ${value === -1 ? 'Unlimited' : value} ${name.replace(/([A-Z])/g,' $1').toLowerCase()}</li>`).join('')}<li>${icon('check',14)} Maximum protection profile</li></ul><button class="button ${key === 'PREMIUM' ? 'primary' : 'secondary'}" data-route="${state.session ? (key === 'FREE' ? 'dashboard' : 'settings') : 'sign-in'}">${key === 'FREE' ? 'Start free' : state.session ? 'Redeem activation key' : 'Sign in to redeem'}</button></article>`).join('')}</div><p class="pricing-note">No checkout or hidden billing flow. Plan access is key-activated.</p></section>`; }
function dashboardPage() { const p = state.profile; const ent = state.entitlements || {}; const stats = state.workspaceStats || {}; const projectLimit = getLimit(ent,'projects'); const scriptLimit = getLimit(ent,'scripts'); const keyLimit = getLimit(ent,'keys'); return `<section class="page dashboard-page"><div class="page-heading"><div><p class="eyebrow">Overview</p><h1>Welcome back, ${escapeHtml(p.display_name)} <span class="wave">✦</span></h1><p class="subheading">Your Nova Auth workspace at a glance.</p></div><div class="heading-actions"><button class="button secondary" data-route="docs">${icon('book',16)} Read docs</button><button class="button primary" data-route="projects">${icon('plus',16)} Create project</button></div></div>${!p.email_verified ? `<div class="inline-alert">${icon('alert',16)}<span>Verify your email before using protected delivery features.</span><button class="button small secondary" data-route="verify-email">Verify email</button></div>` : ''}<div class="stat-grid"><article class="stat-card"><div class="stat-top"><span>Projects</span>${icon('folder',15)}</div><strong>${stats.projects ?? 0}</strong><p>Plan limit: ${projectLimit === -1 ? 'Unlimited' : projectLimit}</p></article><article class="stat-card"><div class="stat-top"><span>Scripts</span>${icon('book',15)}</div><strong>${stats.scripts ?? 0}</strong><p>Plan limit: ${scriptLimit === -1 ? 'Unlimited' : scriptLimit}</p></article><article class="stat-card"><div class="stat-top"><span>Script keys</span>${icon('key',15)}</div><strong>${stats.active_script_keys ?? 0}</strong><p>Plan limit: ${keyLimit === -1 ? 'Unlimited' : keyLimit}</p></article><article class="stat-card"><div class="stat-top"><span>Source versions</span>${icon('shield',15)}</div><strong>${stats.source_versions ?? 0}</strong><p>Protected builds: ${stats.protected_builds ?? 0}</p></article></div><div class="content-grid"><article class="panel plan-overview"><div class="panel-heading"><div><p class="eyebrow">Your plan</p><h2>${formatPlan(p.plan)}</h2><p>${p.plan_expires_at ? `Expires ${formatDate(p.plan_expires_at)}` : 'No expiration set'}</p></div><span class="plan-orb">${icon('shield',28)}</span></div><p class="empty-copy">Projects, scripts, immutable source versions, and script keys are active. Protection, loaders, and analytics are the next milestones.</p><button class="button secondary" data-route="projects">Open projects ${icon('arrow',14)}</button></article><article class="panel getting-started"><div class="panel-heading"><div><h2>Get started</h2><p>Complete your workspace setup.</p></div></div>${[['01','projects','Create a project','Organize scripts and policies.'],['02','projects','Add a script','Save an encrypted source version.'],['03','projects','Generate a script key','Give end users scoped access later.']].map(([number,route,label,copy]) => `<button data-route="${route}"><span class="quick-number">${number}</span><span><b>${label}</b><small>${copy}</small></span>${icon('arrow',15)}</button>`).join('')}</article></div></section>`; }
function settingsPage() { const p = state.profile; return `<section class="page settings-page"><div class="page-heading"><div><p class="eyebrow">Account</p><h1>Settings</h1><p class="subheading">Manage your identity, appearance, security, and plan activation.</p></div></div><div class="settings-grid"><article class="panel"><div class="panel-heading"><div><h2>Account</h2><p>Your Nova Auth identity is managed securely.</p></div></div><form id="profile-form" class="stack-form"><label>Display name<input name="displayName" maxlength="64" value="${escapeHtml(p.display_name)}" required /></label><label>Email<input value="${escapeHtml(p.email)}" disabled /></label><button class="button primary" type="submit">Save profile</button></form></article><article class="panel"><div class="panel-heading"><div><h2>Appearance</h2><p>Your preference is saved to your Nova account.</p></div></div><div class="theme-options theme-grid">${NOVA_THEMES.map(t => { const activeId = normalizeThemePreference(p.theme_preference); return `<button class="theme-option ${activeId === t.id ? 'selected' : ''}" data-theme-choice="${t.id}" title="${escapeHtml(t.desc)}"><span class="theme-swatch" style="background:${t.swatch}" aria-hidden="true"></span><span><b>${escapeHtml(t.label)}</b><small>${escapeHtml(t.desc)}</small></span>${activeId === t.id ? icon('check',14) : ''}</button>`; }).join('')}</div></article><article class="panel plan-settings" id="plan"><div class="panel-heading"><div><p class="eyebrow">Plan & license</p><h2>${formatPlan(p.plan)}</h2><p>Status: ${p.plan === 'FREE' ? 'Free account' : 'Active'} · ${p.plan_expires_at ? `Expires ${formatDate(p.plan_expires_at)}` : 'No expiration'}</p></div><span class="plan-badge">${p.plan}</span></div><form id="redeem-form" class="redeem-form"><label>Activate a plan<input name="activationKey" autocomplete="off" placeholder="NOVA-PREM-..." required /></label><button class="button primary" type="submit">Redeem key</button></form><button class="panel-link" data-route="plans">Pricing overview ${icon('arrow',14)}</button></article><article class="panel"><div class="panel-heading"><div><h2>Security</h2><p>Use a strong, unique password for your account.</p></div></div><button class="button secondary" data-route="forgot-password">Reset password ${icon('arrow',14)}</button></article></div><article class="panel history-panel"><div class="panel-heading"><div><h2>Plan activation history</h2><p>Keys are shown only at creation time; this history never exposes them.</p></div></div>${state.redemptions.length ? `<div class="history-list">${state.redemptions.map(row => `<div><span><b>${formatPlan(row.plan)}</b><small>Previous: ${formatPlan(row.previous_plan)}</small></span><span><b>${formatDate(row.activated_at)}</b><small>${row.expires_at ? `Expires ${formatDate(row.expires_at)}` : 'Lifetime'}</small></span></div>`).join('')}</div>` : '<p class="empty-copy">No activation keys have been redeemed yet.</p>'}</article></section>`; }
function adminKeysPage() { if (!isAdmin()) return denied(); return `<section class="page"><div class="page-heading"><div><p class="eyebrow">Super administrator</p><h1>Plan activation keys</h1><p class="subheading">Plaintext keys are returned only once, immediately after generation.</p></div></div><div class="admin-key-grid"><article class="panel"><div class="panel-heading"><div><h2>Generate keys</h2><p>Keys are cryptographically generated and stored as hashes.</p></div></div><form id="plan-key-form" class="stack-form"><label>Plan<select name="plan"><option value="BASIC">Basic</option><option value="PREMIUM" selected>Premium</option><option value="PRO">Pro</option><option value="ENTERPRISE">Enterprise</option></select></label><label>Duration<select name="duration"><option value="30">30 days</option><option value="90">90 days</option><option value="365">365 days</option><option value="">Lifetime</option></select></label><label>Quantity<select name="quantity"><option value="1">1</option><option value="5">5</option><option value="10">10</option><option value="25">25</option><option value="50">50</option><option value="100">100</option></select></label><label>Maximum redemptions<input type="number" name="maxRedemptions" min="1" max="100000" value="1" required /></label><label>Key expiration<input type="datetime-local" name="keyExpiresAt" /></label><label>Internal note<input name="note" maxlength="500" placeholder="Optional internal context" /></label><button class="button primary" type="submit">${icon('plus',15)} Generate activation keys</button></form></article><article class="panel generated-keys"><div class="panel-heading"><div><h2>Generated keys</h2><p>Copy or export them now. They cannot be shown again.</p></div></div><div id="generated-key-output" class="empty-copy">No keys generated in this session.</div></article></div><article class="panel key-table"><div class="panel-heading"><div><h2>Existing activation keys</h2><p>Only metadata is shown; key secrets never leave secure storage.</p></div><button class="button secondary small" data-action="reload-keys">Refresh</button></div><div id="admin-key-list">${keyRows()}</div></article></section>`; }
function keyRows() { if (!state.planKeys.length) return '<p class="empty-copy">No plan activation keys loaded.</p>'; return `<div class="table-wrap"><table><thead><tr><th>Prefix</th><th>Plan</th><th>Duration</th><th>Uses</th><th>Status</th><th>Created</th></tr></thead><tbody>${state.planKeys.map(key => `<tr><td><code>${escapeHtml(key.key_prefix)}…</code></td><td>${formatPlan(key.plan)}</td><td>${key.duration_days ? `${key.duration_days} days` : 'Lifetime'}</td><td>${key.redemption_count} / ${key.max_redemptions}</td><td>${key.revoked ? 'Revoked' : key.disabled ? 'Disabled' : 'Active'}</td><td>${formatDate(key.created_at)}</td></tr>`).join('')}</tbody></table></div>`; }
function adminPage() { if (!isAdmin()) return denied(); return `<section class="page"><div class="page-heading"><div><p class="eyebrow">Super administrator</p><h1>Administration</h1><p class="subheading">Administrative actions are audited and enforced by the database.</p></div></div><div class="admin-grid"><article class="panel"><span class="admin-icon">${icon('key',24)}</span><h2>Plan activation keys</h2><p>Generate, inspect, revoke, and audit activation keys.</p><button class="button primary" data-route="admin/plan-keys">Manage plan keys ${icon('arrow',14)}</button></article><article class="panel"><span class="admin-icon">${icon('shield',24)}</span><h2>Access controls</h2><p>Super administrator access is assigned server-side to verified accounts only.</p><span class="secure-note">${icon('check',14)} Database enforced</span></article></div></section>`; }
function projectRoute() { const parts = state.route.split('/'); return parts[0] === 'projects' ? parts : []; }
async function hydrateProjectRoute() {
  if (state.route === 'rewards' && state.session) {
    const projectId = state.rewardProjectId || state.projects[0]?.id;
    state.rewardProjectId = projectId || null;
    if (!projectId) { state.rewardGateway = null; state.rewardSteps = []; render(); return; }
    try {
      const [gateway, scripts] = await Promise.all([getRewardGateway(projectId), listProjectScripts(projectId)]);
      if (state.route !== 'rewards') return;
      state.currentScripts = scripts;
      state.rewardGateway = gateway || null;
      state.rewardSteps = gateway?.id ? await listRewardSteps(gateway.id) : [];
      render();
    } catch (error) { toast(error.message || 'Reward settings could not be loaded.', 'error'); }
    return;
  }
  const parts = projectRoute();
  if (parts.length < 2 || !state.session) return;
  const [projectId, section, scriptId] = [parts[1], parts[2], parts[3]];
  try {
    const [project, scripts, keys, webhooks] = await Promise.all([getProject(projectId), listProjectScripts(projectId), listProjectScriptKeys(projectId), getProjectWebhooks(projectId)]);
    if (state.route !== parts.join('/')) return;
    state.currentProject = project;
    state.currentScripts = scripts;
    state.currentKeys = keys;
    state.currentWebhooks = webhooks;
    state.currentAnalytics = await getProjectAnalytics(projectId);
    if (section === 'scripts' && scriptId && scriptId !== 'new') {
      const [script, versions, delivery, builds] = await Promise.all([getScript(scriptId), listScriptVersions(scriptId), getScriptDelivery(scriptId), listScriptBuilds(scriptId)]);
      if (state.route !== parts.join('/')) return;
      state.currentScript = script;
      state.currentVersions = versions;
      state.currentDelivery = delivery;
      state.currentBuilds = builds;
    } else {
      state.currentScript = null;
      state.currentVersions = [];
      state.currentBuilds = [];
      state.currentDelivery = null;
      state.currentAnalytics = [];
    }
    render();
  } catch (error) {
    state.currentProject = null;
    state.currentScripts = [];
    state.currentScript = null;
    state.currentVersions = [];
    state.currentBuilds = [];
    state.currentAnalytics = [];
    toast(error.message || 'That project is unavailable.', 'error');
    if (state.route === parts.join('/')) navigate('projects', true);
  }
}
function projectStatus(project) { return project?.enabled ? '<span class="status enabled">Active</span>' : '<span class="status disabled">Disabled</span>'; }
function emptyState(title, copy, route, label) { return `<article class="panel empty-state"><span class="admin-icon">${icon('folder',24)}</span><h2>${escapeHtml(title)}</h2><p>${escapeHtml(copy)}</p>${route ? `<button class="button primary" data-route="${route}">${icon('plus',15)} ${escapeHtml(label)}</button>` : ''}</article>`; }
function deliveryPanel() {
  const delivery = state.currentDelivery;
  if (!delivery) return '';
  const url = loaderUrl(delivery.loader_slug);
  const requiresKey = delivery.licensing_mode === 'KEY_REQUIRED' || (delivery.licensing_mode === 'HYBRID' && delivery.loader_require_key);
  const command = requiresKey
    ? `script_key = "keyhere"\nloadstring(game:HttpGet("${url}"))()`
    : `loadstring(game:HttpGet("${url}"))()`;
  const online = delivery.loader_enabled && !delivery.delivery_killswitch && delivery.published_build_id;
  const status = online ? 'Online' : delivery.delivery_killswitch ? 'Killed' : delivery.published_build_id ? 'Paused' : 'Awaiting build';
  const games = (delivery.allowed_game_ids || []).join(', ');
  return `<article class="panel delivery-panel"><div class="panel-heading"><div><p class="eyebrow">Secure delivery</p><h2>Loader command</h2><p>Issues a one-time challenge and short-lived build session. Raw source is never used as a loader fallback.</p></div><span class="status ${online ? 'enabled' : 'disabled'}">${status}</span></div><div class="loader-command"><code>${escapeHtml(command)}</code><button class="button secondary small" data-action="copy-loader" data-loader-command="${escapeHtml(command)}">${icon('copy',14)} Copy loader</button></div><p class="empty-copy">${requiresKey ? 'Set <code>script_key</code> to an active script license key. The loader reads it at runtime and starts the challenge flow, so the key never appears in the copied command.' : 'This licensing policy permits keyless sessions. Every request still requires a one-time server challenge.'}</p><form id="delivery-settings-form" class="stack-form delivery-settings"><div class="form-grid"><label><input name="enabled" type="checkbox" ${delivery.loader_enabled ? 'checked' : ''} /> Loader enabled</label><label><input name="killswitch" type="checkbox" ${delivery.delivery_killswitch ? 'checked' : ''} /> Emergency killswitch</label></div>${delivery.licensing_mode === 'HYBRID' ? `<label><input name="requireKey" type="checkbox" ${delivery.loader_require_key ? 'checked' : ''} /> Require keys for hybrid mode</label>` : ''}<label>Allowed Roblox universe IDs<input name="allowedGameIds" value="${escapeHtml(games)}" placeholder="Leave empty for any game, or enter IDs separated by commas" /></label><div><button class="button secondary small" type="submit">Save delivery policy</button></div></form></article>`;
}
function buildsPanel() {
  const builds = state.currentBuilds || [];
  const rows = builds.length ? `<div class="build-list">${builds.map(build => `<div class="build-row"><span class="build-number">B${build.build_number}</span><span><b>${escapeHtml(build.status)}</b><small>Format v${build.format_version} · ${Math.ceil(build.artifact_size / 1024)} KB · ${formatDate(build.created_at)}${build.manifest && build.manifest.vmRegions ? ' · ' + build.manifest.vmRegions + ' VM region' + (build.manifest.vmRegions === 1 ? '' : 's') : ''}${build.manifest && build.manifest.envelope ? ' · sealed' : ''}${build.manifest && build.manifest.virtualizedFunctions && build.manifest.virtualizedFunctions.length ? ' · ' + escapeHtml(build.manifest.virtualizedFunctions.join(', ')) : ''}</small></span><div>${build.status !== 'PUBLISHED' && build.status !== 'REVOKED' ? `<button class="button small primary" data-build-action="PUBLISH" data-build-id="${escapeHtml(build.id)}">${build.status === 'SUPERSEDED' ? 'Rollback' : 'Publish'}</button>` : ''} ${build.status !== 'REVOKED' ? `<button class="button small secondary" data-build-action="REVOKE" data-build-id="${escapeHtml(build.id)}">Revoke</button>` : ''}</div></div>`).join('')}</div>` : `<div class="build-empty"><span class="admin-icon">${icon('shield',24)}</span><div><h3>No protected build published</h3><p>The loader is fail-closed. A source version will not be delivered until a genuine protected artifact has passed verification and been published.</p></div></div>`;
  return `<article class="panel builds-panel" id="builds"><div class="panel-heading"><div><p class="eyebrow">Immutable releases</p><h2>Protected builds</h2><p>Publishing an older verified build performs a rollback without changing source history.</p></div><div><span class="plan-badge">${builds.length} build${builds.length === 1 ? '' : 's'}</span> ${state.currentVersions[0] ? `<button class="button primary small" data-action="protect-latest">${icon('wand',14)} Protect latest</button>` : ''}</div></div>${rows}</article>`;
}
function injectDeliveryPanel() { if (!state.currentDelivery || !state.currentScript) return; const editor = document.querySelector('.editor-panel'); if (editor && !document.querySelector('.delivery-panel')) editor.insertAdjacentHTML('beforebegin', `${deliveryPanel()}${buildsPanel()}`); }
function analyticsPanel() { const rows = state.currentAnalytics || []; if (!rows.length) return ''; const requests = rows.reduce((sum, row) => sum + Number(row.requests || 0), 0); const successes = rows.reduce((sum, row) => sum + Number(row.successes || 0), 0); return `<article class="panel analytics-panel"><div class="panel-heading"><div><p class="eyebrow">Delivery analytics</p><h2>Loader activity</h2><p>Requests from the last 14 days.</p></div><span class="plan-badge">${successes} successful</span></div><div class="stat-grid"><article class="stat-card"><span>Requests</span><strong>${requests}</strong></article><article class="stat-card"><span>Successful</span><strong>${successes}</strong></article><article class="stat-card"><span>Failed</span><strong>${Math.max(0, requests - successes)}</strong></article></div><div class="analytics-bars">${rows.map(row => `<div title="${escapeHtml(row.period_date)}: ${row.requests} requests"><span style="height:${Math.max(4, Math.min(100, Number(row.requests || 0) * 10))}%"></span><small>${new Date(row.period_date).toLocaleDateString(undefined,{month:'numeric',day:'numeric'})}</small></div>`).join('')}</div></article>`; }
function injectProjectPanels() { if (!state.currentProject || !state.currentAnalytics.length || document.querySelector('.analytics-panel')) return; document.querySelector('.page')?.insertAdjacentHTML('beforeend', analyticsPanel()); }

function projectsPage() {
  const limit = getLimit(state.entitlements || {}, 'projects');
  const projectRows = state.projects.length ? `<div class="project-grid">${state.projects.map(project => `<button class="project-card" data-route="projects/${project.id}"><div><span class="project-mark">${initials(project.name)}</span>${projectStatus(project)}</div><h2>${escapeHtml(project.name)}</h2><p>${escapeHtml(project.description || 'No description yet.')}</p><footer><span>${project.scripts} script${project.scripts === 1 ? '' : 's'}</span><span>${escapeHtml(project.role)}</span></footer></button>`).join('')}</div>` : emptyState('No projects yet', 'Create your first Nova Auth project to start protecting Luau scripts.', null, '');
  return `<section class="page"><div class="page-heading"><div><p class="eyebrow">Workspace</p><h1>Projects</h1><p class="subheading">${state.projects.length} / ${limit === -1 ? 'Unlimited' : limit} projects on your current plan.</p></div><button class="button primary" data-action="open-project-create">${icon('plus',15)} Create project</button></div>${state.createProjectOpen ? `<article class="panel create-panel"><div class="panel-heading"><div><h2>Create project</h2><p>Project limits are enforced by Nova Auth.</p></div><button class="icon-button" data-action="close-project-create">×</button></div><form id="create-project-form" class="stack-form"><label>Project name<input name="name" minlength="2" maxlength="80" required autofocus /></label><label>Description<textarea name="description" maxlength="1000" placeholder="What are you protecting?"></textarea></label><button class="button primary" type="submit">Create project</button></form></article>` : ''}${projectRows}</section>`;
}

function projectPage(projectId) {
  const project = state.currentProject;
  if (!project || project.id !== projectId) return `<section class="page">${emptyState('Loading project', 'Fetching your workspace…')}</section>`;
  const base = `projects/${project.id}`;
  const scripts = state.currentScripts.length ? `<div class="compact-list">${state.currentScripts.map(script => `<button data-route="${base}/scripts/${script.id}"><span><b>${escapeHtml(script.name)}</b><small>v${script.latest_version || 0} · ${escapeHtml(script.protection_profile)}</small></span>${projectStatus(script)}${icon('arrow',15)}</button>`).join('')}</div>` : '<p class="empty-copy">No scripts yet.</p>';
  return `<section class="page"><div class="page-heading"><div><p class="eyebrow">Project</p><h1>${escapeHtml(project.name)} ${projectStatus(project)}</h1><p class="subheading">${escapeHtml(project.description || 'No project description.')}</p></div><div class="heading-actions"><button class="button secondary" data-route="${base}/keys">${icon('key',15)} Keys</button><button class="button primary" data-route="${base}/scripts/new">${icon('plus',15)} Add script</button></div></div><nav class="tab-nav"><button class="active" data-route="${base}">Overview</button><button data-route="${base}/scripts">Scripts</button><button data-route="${base}/keys">Keys</button><button disabled>Executions</button><button disabled>Webhooks</button><button data-route="${base}/settings">Settings</button></nav><div class="stat-grid"><article class="stat-card"><div class="stat-top"><span>Scripts</span>${icon('folder',15)}</div><strong>${project.scripts}</strong><p>Limit: ${project.limits?.scripts === -1 ? 'Unlimited' : project.limits?.scripts ?? 0}</p></article><article class="stat-card"><div class="stat-top"><span>Active keys</span>${icon('key',15)}</div><strong>${project.active_keys}</strong><p>Limit: ${project.limits?.keys === -1 ? 'Unlimited' : project.limits?.keys ?? 0}</p></article><article class="stat-card"><div class="stat-top"><span>Source versions</span>${icon('book',15)}</div><strong>${project.source_versions}</strong><p>Immutable saved versions</p></article><article class="stat-card"><div class="stat-top"><span>Executions</span>${icon('clock',15)}</div><strong>0</strong><p>Loader milestone pending</p></article></div><div class="content-grid"><article class="panel"><div class="panel-heading"><div><h2>Scripts</h2><p>Each source save produces an immutable version.</p></div><button class="button small secondary" data-route="${base}/scripts">View all</button></div>${scripts}</article><article class="panel"><div class="panel-heading"><div><h2>Project usage</h2><p>Current plan: ${escapeHtml(formatPlan(project.plan))}</p></div></div><div class="usage-lines"><span><b>${project.scripts}</b> scripts</span><span><b>${project.active_keys}</b> active script keys</span><span><b>${project.source_versions}</b> source versions</span></div></article></div></section>`;
}

function projectScriptsPage(projectId) {
  const project = state.currentProject;
  const base = `projects/${projectId}`;
  return `<section class="page"><div class="page-heading"><div><p class="eyebrow">${escapeHtml(project?.name || 'Project')}</p><h1>Scripts</h1><p class="subheading">Source is encrypted before it is stored.</p></div><button class="button primary" data-route="${base}/scripts/new">${icon('plus',15)} Add script</button></div><nav class="tab-nav"><button data-route="${base}">Overview</button><button class="active" data-route="${base}/scripts">Scripts</button><button data-route="${base}/keys">Keys</button><button data-route="${base}/settings">Settings</button></nav>${state.currentScripts.length ? `<div class="project-grid">${state.currentScripts.map(script => `<button class="project-card script-card" data-route="${base}/scripts/${script.id}"><div>${projectStatus(script)}<span class="plan-badge">${escapeHtml(script.licensing_mode.replace('_',' '))}</span></div><h2>${escapeHtml(script.name)}</h2><p>${escapeHtml(script.description || 'No description yet.')}</p><footer><span>Version ${script.latest_version || 0}</span><span>${escapeHtml(script.protection_profile)}</span></footer></button>`).join('')}</div>` : emptyState('No scripts yet', 'Upload or paste a Luau script to create your first source version.', `${base}/scripts/new`, 'Add script')}</section>`;
}

function newScriptPage(projectId) {
  const project = state.currentProject;
  const plan = getPlanDefinition(project?.plan || state.profile?.plan);
  return `<section class="page"><div class="page-heading"><div><p class="eyebrow">${escapeHtml(project?.name || 'Project')}</p><h1>Add script</h1><p class="subheading">The initial source is stored as version 1.</p></div></div><article class="panel editor-panel"><form id="create-script-form" class="stack-form"><div class="form-grid"><label>Script name<input name="name" minlength="2" maxlength="100" required /></label><label>Protection profile<select name="protectionProfile"><option value="MAXIMUM">Maximum protection</option></select><small>Nova Auth uses one hardened protection profile for every script.</small></label></div><div class="form-grid"><label>Description<input name="description" maxlength="2000" /></label><label>Licensing mode<select name="licensingMode"><option value="KEY_REQUIRED">Key required</option>${state.entitlements?.features?.keyless ? '<option value="KEYLESS">Keyless</option><option value="HYBRID">Hybrid</option>' : ''}</select></label></div><label class="source-label">Luau source<textarea name="source" class="source-editor" spellcheck="false" placeholder="-- Paste your Luau source here" required></textarea></label><label class="file-upload">Upload .lua or .luau<input type="file" accept=".lua,.luau,text/plain" data-action="source-file" /></label><p class="empty-copy">Maximum source size: 1 MB. This creates an encrypted, immutable source version.</p><div><button class="button secondary" type="button" data-route="projects/${projectId}/scripts">Cancel</button> <button class="button primary" type="submit">Save script and version 1</button></div></form></article></section>`;
}

function scriptPage(projectId, scriptId) {
  const script = state.currentScript;
  if (!script || script.id !== scriptId) return `<section class="page">${emptyState('Loading script', 'Fetching script details…')}</section>`;
  const base = `projects/${projectId}/scripts/${scriptId}`;
  const versions = state.currentVersions.length ? `<div class="table-wrap"><table><thead><tr><th>Version</th><th>Created</th><th>Created by</th><th>Size</th><th>Actions</th></tr></thead><tbody>${state.currentVersions.map(version => `<tr><td><b>v${version.version_number}</b></td><td>${formatDate(version.created_at)}</td><td>${escapeHtml(version.created_by_name || 'Nova user')}</td><td>${Math.ceil(version.source_size / 1024)} KB</td><td><button class="button small secondary" data-action="view-source" data-version-id="${version.id}">View</button> <button class="button small secondary" data-action="restore-version" data-version-id="${version.id}">Restore</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty-copy">No source versions were found.</p>';
  return `<section class="page"><div class="page-heading"><div><p class="eyebrow">${escapeHtml(state.currentProject?.name || 'Project')}</p><h1>${escapeHtml(script.name)} ${projectStatus(script)}</h1><p class="subheading">${escapeHtml(script.description || 'No description yet.')} · ${escapeHtml(script.licensing_mode.replace('_',' '))}</p></div><div class="heading-actions"><button class="button secondary" data-route="projects/${projectId}/keys">${icon('key',15)} Keys</button><button class="button primary" data-action="save-source">Save new version</button></div></div><nav class="tab-nav"><button class="active" data-route="${base}">Overview</button><button data-action="view-latest-source">Source</button><button data-action="scroll-versions">Versions</button><button data-action="scroll-builds">Builds</button><button data-route="projects/${projectId}/keys">Keys</button><button data-action="script-settings">Settings</button></nav><article class="panel editor-panel"><div class="panel-heading"><div><h2>Source editor</h2><p>Viewing and saving source requires an Owner, Admin, or Developer role.</p></div><span class="plan-badge">Latest: v${script.latest_version || 0}</span></div><textarea id="script-source" class="source-editor" spellcheck="false" placeholder="Select Source or View on a version to load encrypted source."></textarea><p class="empty-copy">Saving always creates a new immutable version. Turn on <b>auto-obfuscate</b> in script settings to protect every version automatically${script.auto_protect ? ' (currently on' + (script.auto_publish ? ' + auto-publish' : '') + ')' : ' (currently off)'}, or use Protect latest for one-off builds.</p></article><article class="panel versions-panel" id="versions"><div class="panel-heading"><div><h2>Version history</h2><p>Restoring an old version creates a new version; history is never overwritten.</p></div></div>${versions}</article><article class="panel script-settings-panel" id="script-settings" hidden><div class="panel-heading"><div><h2>Script settings</h2><p>Protection, licensing, and auto-obfuscation for this script. Every build uses the hardened pipeline: AST renames, constant protection, control-flow transforms, VM regions, and integrity tripwires.</p></div></div><form id="script-settings-form" class="stack-form"><div class="form-grid"><label>Name<input name="name" value="${escapeHtml(script.name)}" required /></label><label>Description<input name="description" value="${escapeHtml(script.description)}" /></label></div><div class="form-grid"><label>Protection<select name="protectionProfile"><option value="MAXIMUM" selected>Maximum protection</option></select></label><label>Licensing<select name="licensingMode"><option value="KEY_REQUIRED" ${script.licensing_mode === 'KEY_REQUIRED' ? 'selected' : ''}>Key required</option>${state.entitlements?.features?.keyless ? `<option value="KEYLESS" ${script.licensing_mode === 'KEYLESS' ? 'selected' : ''}>Keyless</option><option value="HYBRID" ${script.licensing_mode === 'HYBRID' ? 'selected' : ''}>Hybrid</option>` : ''}</select></label></div><label><input name="enabled" type="checkbox" ${script.enabled ? 'checked' : ''} /> Enabled</label><label class="obf-toggle"><input name="autoProtect" type="checkbox" ${script.auto_protect ? 'checked' : ''} /><span><b>Auto-obfuscate on save</b><small>Automatically create a protected build after each source version.</small></span></label><label class="obf-toggle"><input name="autoPublish" type="checkbox" ${script.auto_publish ? 'checked' : ''} /><span><b>Auto-publish verified builds</b><small>Publish auto-protected builds once they pass verification (needs auto-obfuscate).</small></span></label><div><button class="button primary" type="submit">Save settings</button> <button class="button secondary" type="button" data-action="delete-script">Delete script</button></div></form></article></section>`;
}

function projectKeysPage(projectId) {
  const project = state.currentProject;
  const scripts = state.currentScripts;
  const keyRows = state.currentKeys.length ? `<div class="table-wrap"><table><thead><tr><th>Prefix</th><th>Scope</th><th>Status</th><th>Expiry</th><th>Note</th><th>Actions</th></tr></thead><tbody>${state.currentKeys.map(key => `<tr><td><code>${escapeHtml(key.key_prefix)}…</code></td><td>${key.scripts?.length ? `${key.scripts.length} script${key.scripts.length === 1 ? '' : 's'}` : 'Project-wide'}</td><td>${key.revoked ? 'Revoked' : !key.enabled ? 'Disabled' : key.expires_at && new Date(key.expires_at) <= new Date() ? 'Expired' : 'Active'}<small class="table-hint">HWID: 1 device</small></td><td>${key.expires_at ? formatDate(key.expires_at) : 'Lifetime'}</td><td>${escapeHtml(key.note || '—')}</td><td>${!key.revoked ? `<button class="button small secondary" data-key-action="REVOKE" data-key-id="${key.id}">Revoke</button>` : ''} ${key.enabled && !key.revoked ? `<button class="button small secondary" data-key-action="DISABLE" data-key-id="${key.id}">Disable</button>` : !key.revoked ? `<button class="button small secondary" data-key-action="ENABLE" data-key-id="${key.id}">Enable</button>` : ''} ${!key.revoked ? `<button class="button small secondary" data-key-action="EXTEND" data-key-id="${key.id}">Extend</button><button class="button small secondary" data-key-action="RESET_DEVICES" data-key-id="${key.id}">Reset HWID</button><button class="button small secondary" data-key-action="DELETE" data-key-id="${key.id}">Delete</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty-copy">No script license keys yet.</p>';
  return `<section class="page"><div class="page-heading"><div><p class="eyebrow">${escapeHtml(project?.name || 'Project')}</p><h1>Script license keys</h1><p class="subheading">These are separate from Nova Auth plan activation keys.</p></div></div><nav class="tab-nav"><button data-route="projects/${projectId}">Overview</button><button data-route="projects/${projectId}/scripts">Scripts</button><button class="active" data-route="projects/${projectId}/keys">Keys</button><button data-route="projects/${projectId}/settings">Settings</button></nav>${state.generatedScriptKey ? `<article class="panel generated-key-card"><p class="eyebrow">Copy now</p><h2>New script license key</h2><code>${escapeHtml(state.generatedScriptKey)}</code><button class="button secondary small" data-action="copy-generated-script-key">${icon('copy',14)} Copy key</button><p class="empty-copy">This plaintext key is shown once. Only a SHA-256 hash is stored.</p></article>` : ''}<div class="settings-grid"><article class="panel"><div class="panel-heading"><div><h2>Generate key</h2><p>Securely generated for script end users.</p></div></div><form id="generate-script-key-form" class="stack-form"><label>Scripts with access<select name="scriptIds" multiple size="${Math.max(2, Math.min(5, scripts.length || 2))}">${scripts.map(script => `<option value="${script.id}">${escapeHtml(script.name)}</option>`).join('')}</select></label><label>Duration<select name="duration"><option value="">Lifetime</option><option value="3600">1 hour</option><option value="86400">1 day</option><option value="259200">3 days</option><option value="604800">7 days</option><option value="2592000" selected>30 days</option><option value="7776000">90 days</option><option value="custom">Custom days</option></select></label><label class="custom-duration" hidden>Custom days<input type="number" name="customDays" min="1" max="36500" /></label><div class="form-grid"><label>Maximum devices<input name="maxDevices" type="number" min="1" max="100000" placeholder="Unlimited" /></label><label>Maximum executions<input name="maxExecutions" type="number" min="1" max="100000000" placeholder="Unlimited" /></label></div><label>Discord ID (optional)<input name="discordId" inputmode="numeric" pattern="[0-9]{17,20}" /></label><label>Note<input name="note" maxlength="500" /></label><button class="button primary" type="submit">Generate script key</button></form></article><article class="panel"><div class="panel-heading"><div><h2>Keys</h2><p>Plan limit: ${project?.limits?.keys === -1 ? 'Unlimited' : project?.limits?.keys ?? 0} active keys.</p></div></div>${keyRows}</article></div></section>`;
}

function projectSettingsPage(projectId) {
  const project = state.currentProject;
  return `<section class="page"><div class="page-heading"><div><p class="eyebrow">${escapeHtml(project?.name || 'Project')}</p><h1>Project settings</h1><p class="subheading">Changes are audited and server-authorized.</p></div></div><article class="panel"><form id="project-settings-form" class="stack-form"><label>Name<input name="name" minlength="2" maxlength="80" value="${escapeHtml(project?.name)}" required /></label><label>Description<textarea name="description" maxlength="1000">${escapeHtml(project?.description || '')}</textarea></label><label><input name="enabled" type="checkbox" ${project?.enabled ? 'checked' : ''} /> Project enabled</label><div><button class="button primary" type="submit">Save project</button> <button class="button secondary" type="button" data-action="delete-project">Delete project</button></div></form></article></section>`;
}
function projectExecutionsPage(projectId) { const rows=state.currentAnalytics||[];const requests=rows.reduce((sum,row)=>sum+Number(row.requests||0),0);const successes=rows.reduce((sum,row)=>sum+Number(row.successes||0),0);return `<section class="page"><div class="page-heading"><div><p class="eyebrow">${escapeHtml(state.currentProject?.name||'Project')}</p><h1>Executions</h1><p class="subheading">Server-recorded loader activity for the last 14 days.</p></div></div><nav class="tab-nav"><button data-route="projects/${projectId}">Overview</button><button data-route="projects/${projectId}/scripts">Scripts</button><button data-route="projects/${projectId}/keys">Keys</button><button class="active">Executions</button><button data-route="projects/${projectId}/webhooks">Webhooks</button></nav><div class="stat-grid"><article class="stat-card"><div class="stat-top"><span>Requests</span>${icon('clock',15)}</div><strong>${requests}</strong><p>All loader attempts</p></article><article class="stat-card"><div class="stat-top"><span>Successful</span>${icon('check',15)}</div><strong>${successes}</strong><p>Authorized sessions</p></article><article class="stat-card"><div class="stat-top"><span>Failed</span>${icon('alert',15)}</div><strong>${Math.max(0,requests-successes)}</strong><p>Rejected server-side</p></article><article class="stat-card"><div class="stat-top"><span>Success rate</span>${icon('shield',15)}</div><strong>${requests?Math.round(successes/requests*100):0}%</strong><p>Verified delivery</p></article></div>${rows.length?analyticsPanel():`<article class="panel empty-state"><span class="admin-icon">${icon('clock',24)}</span><h2>No executions recorded</h2><p>Activity appears here after a published loader is requested.</p></article>`}</section>`; }
function projectWebhooksPage(projectId) { const w=state.currentWebhooks||{};return `<section class="page"><div class="page-heading"><div><p class="eyebrow">${escapeHtml(state.currentProject?.name||'Project')}</p><h1>Webhooks</h1><p class="subheading">Send execution and security events to trusted HTTPS endpoints.</p></div></div><nav class="tab-nav"><button data-route="projects/${projectId}">Overview</button><button data-route="projects/${projectId}/scripts">Scripts</button><button data-route="projects/${projectId}/keys">Keys</button><button data-route="projects/${projectId}/executions">Executions</button><button class="active">Webhooks</button></nav><article class="panel"><form id="project-webhooks-form" class="stack-form"><label class="switch-label"><input type="checkbox" name="enabled" ${w.webhooks_enabled?'checked':''}> Enable project webhooks</label><label>Logs webhook<input type="url" name="logsUrl" value="${escapeHtml(w.logs_webhook_url||'')}" placeholder="https://discord.com/api/webhooks/…"><small>Successful authorization, key issuance, and loader execution events.</small></label><label>Alerts webhook<input type="url" name="alertUrl" value="${escapeHtml(w.alert_webhook_url||'')}" placeholder="https://discord.com/api/webhooks/…"><small>Rejected requests, replay attempts, killswitch changes, and key revocations.</small></label><p class="empty-copy">Only HTTPS endpoints are accepted. Webhook secrets are never returned by public loaders.</p><button class="button primary" type="submit">Save webhooks</button></form></article></section>`; }
function globalKeysPage() { return `<section class="page"><div class="page-heading"><div><p class="eyebrow">Access control</p><h1>Script license keys</h1><p class="subheading">Choose a project to generate, pause, extend, or revoke end-user keys.</p></div></div>${state.projects.length ? `<div class="project-grid">${state.projects.map(project => `<button class="project-card" data-route="projects/${project.id}/keys"><div><span class="project-mark">${initials(project.name)}</span>${icon('arrow',16)}</div><h2>${escapeHtml(project.name)}</h2><p>Manage scoped script access and device or execution limits.</p><footer><span>${project.scripts} scripts</span><span>Open keys</span></footer></button>`).join('')}</div>` : emptyState('Create a project first','Script keys are scoped to a Nova Auth project.','projects','Open projects')}</section>`; }

function profilePage() { const p=state.profile; return `<section class="page"><div class="profile-hero panel"><span class="profile-avatar">${initials(p.display_name)}</span><div><p class="eyebrow">${escapeHtml(p.role.replace('_',' '))}</p><h1>${escapeHtml(p.display_name)}</h1><p>${escapeHtml(p.email)}</p></div><span class="plan-badge">${formatPlan(p.plan)}</span></div><div class="profile-grid"><article class="panel"><div class="panel-heading"><div><h2>Account details</h2><p>Your verified Nova Auth identity.</p></div></div><div class="detail-grid"><span><small>Email</small><b>${escapeHtml(p.email)}</b></span><span><small>Account ID</small><b><code>${escapeHtml(p.id)}</code></b></span><span><small>Member since</small><b>${formatDate(p.created_at)}</b></span><span><small>Access</small><b>${p.email_verified ? 'Verified' : 'Verification required'}</b></span></div></article><article class="panel membership-card"><p class="eyebrow">Membership</p><h2>${formatPlan(p.plan)}</h2><p>${p.plan_expires_at ? `Expires ${formatDate(p.plan_expires_at)}` : 'No expiration'}</p><button class="button secondary" data-route="plans">View all plan limits</button></article><article class="panel"><div class="panel-heading"><div><h2>Public profile name</h2><p>Used across your Nova Auth workspace.</p></div></div><form id="profile-form" class="stack-form"><label>Display name<input name="displayName" maxlength="64" value="${escapeHtml(p.display_name)}" required></label><button class="button primary" type="submit">Save changes</button></form></article><article class="panel"><div class="panel-heading"><div><h2>Security</h2><p>Password and connected identities.</p></div></div><button class="button secondary" data-route="forgot-password">Reset password</button> <button class="button secondary" data-route="discord">Discord connection</button></article></div></section>`; }

function discordPage() { const identity=state.session?.user?.identities?.find(item=>item.provider==='discord'); return `<section class="page"><div class="page-heading"><div><p class="eyebrow">Integration</p><h1>Discord connection</h1><p class="subheading">Link Discord through Supabase OAuth without sharing your password.</p></div></div><article class="panel discord-card"><span class="discord-orb">${icon('discord',30)}</span><div><h2>${identity ? 'Discord connected' : 'Connect Discord'}</h2><p>${identity ? `Identity ${escapeHtml(identity.identity_data?.full_name || identity.identity_data?.name || identity.id)} is linked to this account.` : 'Use Discord for account sign-in and future project notifications.'}</p></div><button class="button ${identity ? 'secondary' : 'primary'}" data-action="link-discord" ${identity ? 'disabled' : ''}>${identity ? `${icon('check',15)} Connected` : `${icon('discord',15)} Connect Discord`}</button></article><article class="panel docs-callout"><h2>Provider setup</h2><p>If Discord reports “provider is not enabled,” enable Discord in Supabase Authentication → Providers and add <code>https://scripthub.online/novaauth/oauth/callback</code> to the allowed redirect URLs.</p></article></section>`; }

function docsPage() { const loader='script_key = "NOVA-SCR-..."\nloadstring(game:HttpGet("https://scripthub.online/novaauth/loader/your-loader.lua"))()'; return `<section class="page docs-page"><div class="page-heading"><div><p class="eyebrow">Developer documentation</p><h1>Build, license, and deliver</h1><p class="subheading">Working documentation for the current Nova Auth platform.</p></div></div><div class="docs-layout"><aside class="panel docs-index"><a href="#quickstart">Quickstart</a><a href="#loader">Loader</a><a href="#keys">Script keys</a><a href="#rewards">Rewards</a><a href="#security">Security</a></aside><div class="docs-content"><article class="panel" id="quickstart"><p class="eyebrow">01</p><h2>Quickstart</h2><ol><li>Create a project.</li><li>Add a Luau script; source version 1 is encrypted and immutable.</li><li>Create and publish a verified protected build.</li><li>Generate a script key and copy the loader command.</li></ol></article><article class="panel" id="loader"><p class="eyebrow">02</p><h2>Loader</h2><p>The copied loader is a static two-line command. It sets <code>script_key</code>, then the bootstrap reads the key and the game id at runtime and exchanges a one-use challenge for a short-lived execution session. Key material travels in the follow-up request path, never in <code>?key=</code>. NovaAuth derives the device fingerprint server-side.</p><pre><code>${escapeHtml(loader)}</code></pre></article><article class="panel" id="keys"><p class="eyebrow">03</p><h2>Script keys</h2><p>Keys can be scoped to selected scripts with expiry, device, execution, and Discord constraints. Plaintext is shown once; only its SHA-256 hash is retained.</p></article><article class="panel" id="rewards"><p class="eyebrow">04</p><h2>Rewards</h2><p>Connect Linkvertise, Work.ink, or LootLabs. Provider completion is verified server-side before Nova Auth issues a temporary script key.</p></article><article class="panel" id="security"><p class="eyebrow">05</p><h2>Security model</h2><p>Protection raises reverse-engineering cost. Authorization remains server-side and every execution is scoped to a project, script, build, challenge, session, expiry, and unique token. Never gate premium behind <code>getgenv().KEY_TIER == "premium"</code> or any client string comparison: an attacker can set that global for free or flip the branch after hooking the dispatcher. Ship premium as separate server-scoped scripts/keys with HWID binding, execution limits, and killswitch instead. Keys travel in the URL path only (never <code>?key=</code>), challenges are one-time with 45s/90s expiry plus per-device velocity caps, payloads are hash- and HMAC-verified, and VM constants use per-build position-keyed encoding with decoy pool entries. Every build is additionally sealed in a per-build encrypted envelope with its globals localized and comments stripped, every delivery is re-encrypted per request with fresh keys and locals, dead honeypot key-checks sit outside the envelope so static dumpers chase branches that never run, the three delivery steps must come from the same client, and every failed attempt is recorded for review.</p></article></div></div></section>`; }

function apiPage() { return `<section class="page"><div class="page-heading"><div><p class="eyebrow">HTTP interface</p><h1>API & endpoints</h1><p class="subheading">Stable public routes backed by server-side policy enforcement.</p></div></div><div class="api-grid"><article class="panel"><span class="method get">GET</span><h2>/novaauth/loader/:id.lua</h2><p>Returns a static bootstrap that reads <code>script_key</code> at runtime, then starts the loader challenge for a short-lived execution session.</p></article><article class="panel"><span class="method get">GET</span><h2>/reward/:slug</h2><p>Renders a branded reward gateway and issues temporary access only after provider verification.</p></article><article class="panel"><span class="method post">POST</span><h2>Public validation</h2><p>Validation is intentionally performed through loader challenge/session exchange so reusable authorization secrets are not exposed.</p></article></div><article class="panel api-note"><h2>Authentication</h2><p>Dashboard calls use your Supabase user JWT. Service-only database functions are not granted to browser roles.</p></article></section>`; }

function changelogPage() { const entries=[['5 Sep 2026','Obfuscator workspace','Standalone Luraph-grade obfuscation in the Obfuscate tab: AST renames, constant and string protection, control-flow transforms, optional VM virtualization, integrity tripwires, plus per-script auto-obfuscation toggles.'],['4 Sep 2026','Delivery hardening','Sealed per-build encrypted envelopes, per-request encrypted payloads, honeypot key-checks, global localization, comment stripping, and challenge velocity caps.'],['1 Sep 2026','Rewards foundation','Added branded reward gateways, Linkvertise/Work.ink/LootLabs verification, temporary keys, cooldowns, country blocks, and generous plan limits.'],['1 Sep 2026','Secure loader sessions','Added one-use challenges, short-lived execution sessions, replay protection, signed manifests, immutable builds, rollback, and killswitches.'],['31 Aug 2026','Projects and versioning','Added projects, encrypted immutable source versions, licensing modes, and script access keys.']]; return `<section class="page"><div class="page-heading"><div><p class="eyebrow">Release notes</p><h1>Changelog</h1><p class="subheading">What changed across Nova Auth.</p></div></div><div class="timeline">${entries.map(([date,title,copy])=>`<article class="panel"><time>${date}</time><span></span><div><h2>${title}</h2><p>${copy}</p></div></article>`).join('')}</div></section>`; }

function obfPreset() { return state.obf.preset && PRESETS[state.obf.preset] ? state.obf.preset : 'luraph'; }
function obfOpts() {
  const defs = PRESETS[obfPreset()].options;
  if (!state.obf.opts) state.obf.opts = { ...defs };
  return state.obf.opts;
}
function obfCanUseVM() { return hasFeature(state.entitlements || {}, 'virtualization'); }
function obfPresetLocked(preset) {
  if (preset !== 'luarmor' && preset !== 'maximum') return false;
  if (!state.session) return false;
  return !isPresetAvailable(preset, state.entitlements || {});
}
function obfServerOptions() {
  const opts = obfOpts();
  return {
    virtualize: Boolean(opts.virtualize) && obfCanUseVM(),
    maxVmRegions: Math.max(0, Math.min(10, Number(opts.maxVmRegions) || 0)),
    controlFlow: Boolean(opts.controlFlow),
    envelope: Boolean(opts.envelope),
    honeypots: Boolean(opts.honeypots),
    intensity: Math.max(0, Math.min(1, Number(opts.controlFlowIntensity) || 0)),
  };
}
function obfStats() {
  const manifest = state.obf.manifest;
  if (!manifest) return '';
  const inBytes = new TextEncoder().encode(state.obf.input || '').length;
  const outBytes = new TextEncoder().encode(state.obf.output || '').length;
  const ratio = inBytes ? (outBytes / inBytes).toFixed(1) : '—';
  const vm = manifest.vmRegions ?? 0;
  const fns = (manifest.virtualizedFunctions || []).map(fn => `<code>${escapeHtml(fn)}</code>`).join(' ') || '—';
  const passes = (manifest.passes || []).length;
  const catalog = (manifest.passCatalog || []).length;
  const seed = manifest.seedCommitment ? String(manifest.seedCommitment).slice(0, 12) + '…' : '—';
  const ms = manifest.elapsedMs ?? '—';
  return `<article class="panel obf-stats"><div class="panel-heading"><div><p class="eyebrow">Build report</p><h2>What this build did</h2></div><span class="plan-badge">${escapeHtml(manifest.preset || manifest.pipeline || 'custom')}</span></div><div class="obf-stat-grid"><span><small>Input</small><b>${inBytes.toLocaleString()} B</b></span><span><small>Output</small><b>${outBytes.toLocaleString()} B</b></span><span><small>Blowup</small><b>×${ratio}</b></span><span><small>Passes</small><b>${passes} / ${catalog}</b></span><span><small>VM regions</small><b>${vm}</b></span><span><small>Build time</small><b>${ms} ms</b></span><span><small>Seed commitment</small><b><code>${escapeHtml(seed)}</code></b></span></div><p class="empty-copy">Virtualized functions: ${fns}</p><details class="obf-passes"><summary>Applied passes (${passes})</summary><div class="obf-pass-list">${(manifest.passes || []).map(p => `<code>${escapeHtml(p)}</code>`).join(' ')}</div></details></article>`;
}

function obfuscatorPage() {
  const preset = obfPreset();
  const opts = obfOpts();
  const canVM = obfCanUseVM();
  const presetCards = Object.entries(PRESETS).map(([id, def]) => {
    const locked = obfPresetLocked(id);
    return `<button class="obf-preset ${preset === id ? 'selected' : ''}" data-obf-preset="${id}" ${locked ? 'disabled title="Requires a plan with virtualization"' : ''}><span><b>${escapeHtml(def.label)}${locked ? ' 🔒' : ''}</b><small>${escapeHtml(def.desc)}</small></span>${preset === id ? icon('check', 14) : ''}</button>`;
  }).join('');
  const toggle = (key, label, hint) => `<label class="obf-toggle"><input type="checkbox" data-obf-opt="${key}" ${opts[key] ? 'checked' : ''} /><span><b>${label}</b><small>${hint}</small></span></label>`;
  const vmNote = state.session && !canVM
    ? `<p class="empty-copy">${icon('alert', 13)} Virtualization is a paid plan feature. Luarmor and Maximum presets plus the VM toggle unlock with Basic or higher — other layers run fully on every plan.</p>`
    : !state.session
      ? `<p class="empty-copy">Signed-out preview: every preset runs locally in your browser. Sign in to protect via the server pipeline and save outputs as script versions.</p>`
      : '';
  const manifest = state.obf.manifest;
  return `<section class="page obf-page"><div class="page-heading"><div><p class="eyebrow">Protection workspace</p><h1>Obfuscator</h1><p class="subheading">Standalone Luraph-grade engine v${escapeHtml(OBFUSCATOR_VERSION)} · ${OBF_PASS_CATALOG.length} passes · runs locally, nothing uploaded unless you choose server protect.</p></div><div class="heading-actions"><button class="button secondary" data-action="obf-sample">${icon('wand', 15)} Load sample</button><button class="button primary" data-action="obf-run" ${state.obf.busy ? 'disabled' : ''}>${icon('shield', 15)} ${state.obf.busy ? 'Obfuscating…' : 'Obfuscate'}</button></div></div>`
  + `<div class="stat-grid"><article class="stat-card"><div class="stat-top"><span>AST transforms</span>${icon('wand', 15)}</div><strong>${opts.renameLocals ? 'On' : 'Off'}</strong><p>Scope-aware renames, boolean/nil rewrites</p></article><article class="stat-card"><div class="stat-top"><span>Constants</span>${icon('shield', 15)}</div><strong>${opts.encryptNumbers ? 'Locked' : 'Off'}</strong><p>Hex, binary, folded numbers · byte-escaped strings</p></article><article class="stat-card"><div class="stat-top"><span>Control flow</span>${icon('terminal', 15)}</div><strong>${opts.controlFlow ? Math.round((opts.controlFlowIntensity || 0) * 100) + '%' : 'Off'}</strong><p>Opaque predicates, junk loops, flattening</p></article><article class="stat-card"><div class="stat-top"><span>VM regions</span>${icon('check', 15)}</div><strong>${opts.virtualize && canVM ? (opts.maxVmRegions || 0) : opts.virtualize ? 'Locked' : 'Off'}</strong><p>Bytecode virtualization with integrity tripwires</p></article></div>`
  + `<article class="panel"><div class="panel-heading"><div><p class="eyebrow">Preset</p><h2>Protection strength</h2><p>Presets fill the toggles below. Fine-tune anything afterwards.</p></div></div><div class="obf-presets">${presetCards}</div>${vmNote}</article>`
  + `<article class="panel"><div class="panel-heading"><div><p class="eyebrow">Layers</p><h2>What to apply</h2><p>Every layer is semantics-preserving and fail-closed.</p></div></div><div class="obf-toggles">`
  + toggle('renameLocals', 'AST renaming', 'Luraph-style short locals, params, loop vars')
  + toggle('encryptNumbers', 'Number protection', 'Hex, binary, underscore layouts + additive splits')
  + `<label class="obf-toggle"><span><b>String protection</b><small>Byte escapes, fragment concat, or encrypted table</small></span><select data-obf-opt="encryptStrings"><option value="escape" ${opts.encryptStrings === 'escape' ? 'selected' : ''}>Byte escapes</option><option value="split" ${opts.encryptStrings === 'split' ? 'selected' : ''}>Split + concat</option><option value="table" ${opts.encryptStrings === 'table' ? 'selected' : ''}>Encrypted table</option><option value="off" ${!opts.encryptStrings || opts.encryptStrings === 'off' ? 'selected' : ''}>Off</option></select></label>`
  + toggle('stringTable', 'String table shuffle', 'Hoist literals into a shuffled local table')
  + toggle('localizeGlobals', 'Global localization', 'Cache game, math, string, bit32 in random locals')
  + toggle('controlFlow', 'Control-flow transforms', 'Opaque branches, junk loops, chunk wrapper')
  + `<label class="obf-toggle"><span><b>Flow intensity</b><small>How aggressively to inject decoy flow</small></span><input type="range" min="0" max="100" value="${Math.round((opts.controlFlowIntensity || 0) * 100)}" data-obf-opt="controlFlowIntensity" /></label>`
  + `<label class="obf-toggle ${canVM || !state.session ? '' : 'locked'}"><input type="checkbox" data-obf-opt="virtualize" ${opts.virtualize ? 'checked' : ''} ${canVM || !state.session ? '' : 'disabled'} /><span><b>VM virtualization ${canVM || !state.session ? '' : '(plan locked)'}</b><small>Compile functions to randomized bytecode regions</small></span></label>`
  + `<label class="obf-toggle"><span><b>Max VM regions</b><small>Cap on auto-virtualized functions (0–10)</small></span><input type="number" min="0" max="10" value="${opts.maxVmRegions ?? 6}" data-obf-opt="maxVmRegions" /></label>`
  + toggle('integrity', 'Integrity tripwires', 'Pool/code length checks, invalid-constant traps')
  + toggle('honeypots', 'Honeypot branches', 'Dead getgenv key-check decoys for dumpers')
  + toggle('envelope', 'Self-decoding envelope', 'Whole payload becomes one xor+base64 blob')
  + toggle('minify', 'Minify', 'Strip comments and indentation')
  + `</div><div class="obf-seed"><label>Build seed (optional)<input data-obf-opt="seed" value="${escapeHtml(state.obf.seed || '')}" placeholder="Empty = fresh randomness every build" autocomplete="off" /><small>Same seed + same input = identical output. The seed itself never appears in builds.</small></label></div></article>`
  + (state.obf.error ? `<div class="form-notice error">${icon('alert', 16)}<span>${escapeHtml(state.obf.error)}</span></div>` : '')
  + `<div class="obf-editors"><article class="panel"><div class="panel-heading"><div><h2>Input Luau</h2><p>Paste source or upload a .lua file. Stays in your browser.</p></div><div class="heading-actions"><label class="button secondary small file-upload">Upload<input type="file" accept=".lua,.luau,text/plain" data-action="obf-file" /></label><button class="button secondary small" data-action="obf-clear">Clear</button></div></div><textarea id="obf-input" class="source-editor" spellcheck="false" placeholder="-- Paste Luau here, e.g. print(&quot;hello world!&quot;)">${escapeHtml(state.obf.input || '')}</textarea><div class="obf-run-row"><button class="button primary" data-action="obf-run" ${state.obf.busy ? 'disabled' : ''}>${icon('wand', 15)} Obfuscate locally</button>${state.session ? `<button class="button secondary" data-action="obf-server" ${state.obf.busy ? 'disabled' : ''}>${icon('shield', 15)} Protect via server</button>` : `<button class="button secondary" data-route="sign-in">Sign in for server builds</button>`}</div><p class="empty-copy">Tip: mark hot functions with <code>--!nova-vm</code> on the line above <code>local function</code> to force virtualization; add <code>--!nova-no-vm</code> to keep a function native.</p></article>`
  + `<article class="panel"><div class="panel-heading"><div><h2>Obfuscated output</h2><p>${manifest ? `Built with ${escapeHtml(manifest.preset || manifest.pipeline || 'custom')} profile.` : 'Your protected code appears here.'}</p></div><div class="heading-actions"><button class="button secondary small" data-action="obf-copy" ${state.obf.output ? '' : 'disabled'}>${icon('copy', 14)} Copy</button><button class="button secondary small" data-action="obf-download" ${state.obf.output ? '' : 'disabled'}>Download</button></div></div><textarea id="obf-output" class="source-editor" spellcheck="false" readonly placeholder="-- Obfuscated output">${escapeHtml(state.obf.output || '')}</textarea>${obfStats()}`
  + (state.session && state.projects.length && state.obf.output ? `<form id="obf-send-form" class="obf-send"><label>Save output as a new script<select name="projectId">${state.projects.map(p => `<option value="${p.id}" ${state.obf.sendProjectId === p.id ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}</select></label><label>Script name<input name="scriptName" maxlength="100" placeholder="My protected script" required /></label><button class="button primary small" type="submit">Save as script v1</button></form><p class="empty-copy">Saving creates an encrypted immutable version. Turn on auto-obfuscation in that script's settings to protect every future version.</p>` : state.session && state.obf.output ? `<p class="empty-copy">Create a project first to save outputs as versioned scripts.</p>` : '')
  + `</article></div></section>`;
}

function obfCollectOptions() {
  const opts = obfOpts();
  document.querySelectorAll('[data-obf-opt]').forEach(el => {
    const key = el.dataset.obfOpt;
    if (key === 'seed') { state.obf.seed = el.value; return; }
    if (el.type === 'checkbox') opts[key] = el.checked;
    else if (el.type === 'range') opts[key === 'controlFlowIntensity' ? 'controlFlowIntensity' : key] = Number(el.value) / 100;
    else if (el.type === 'number') opts[key] = Math.max(0, Math.min(10, Number(el.value) || 0));
    else if (el.tagName === 'SELECT') opts[key] = el.value === 'off' ? false : el.value;
    else opts[key] = el.value;
  });
  if (state.session && !obfCanUseVM()) opts.virtualize = false;
  return opts;
}
async function obfRunLocal() {
  obfCollectOptions();
  const input = document.querySelector('#obf-input')?.value ?? state.obf.input ?? '';
  state.obf.input = input;
  state.obf.error = '';
  state.obf.manifest = null;
  state.obf.output = '';
  if (!input.trim()) { state.obf.error = 'Paste Luau source first.'; render(); return; }
  state.obf.busy = true;
  render();
  await new Promise(resolve => setTimeout(resolve, 30));
  try {
    const opts = { ...obfOpts(), seed: (state.obf.seed || '').trim() || undefined };
    if (opts.encryptStrings === 'off') opts.encryptStrings = false;
    if (state.session && !obfCanUseVM()) opts.virtualize = false;
    const result = obfuscate(input, { ...opts });
    state.obf.output = result.source;
    state.obf.manifest = { ...result.manifest, preset: obfPreset() };
    toast(`Obfuscated with ${PRESETS[obfPreset()].label}: ${result.manifest.vmRegions} VM region(s).`);
  } catch (error) {
    state.obf.error = error.message || 'Obfuscation failed.';
  } finally {
    state.obf.busy = false;
    render();
    document.querySelector('#obf-output')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}
async function obfRunServer() {
  obfCollectOptions();
  const input = document.querySelector('#obf-input')?.value ?? state.obf.input ?? '';
  state.obf.input = input;
  state.obf.error = '';
  if (!input.trim()) { state.obf.error = 'Paste Luau source first.'; render(); return; }
  state.obf.busy = true;
  render();
  try {
    const result = await sourceOperation({ action: 'obfuscate', source: input, options: obfServerOptions() });
    state.obf.output = result.source;
    state.obf.manifest = { ...(result.manifest || {}), preset: 'server-' + obfPreset() };
    toast(`Server build complete: ${result.manifest?.vmRegions ?? 0} VM region(s).`);
  } catch (error) {
    state.obf.error = error.message || 'Server protection failed.';
  } finally {
    state.obf.busy = false;
    render();
    document.querySelector('#obf-output')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function rewardPage() {
  const project=state.projects.find(item=>item.id===state.rewardProjectId)||state.projects[0]; const g=state.rewardGateway;
  if(!project) return `<section class="page"><div class="page-heading"><div><p class="eyebrow">Rewards</p><h1>Reward links</h1></div></div>${emptyState('Create a project first','Reward keys must be scoped to one or more project scripts.','projects','Create project')}</section>`;
  const defaults={enabled:true,title:'Unlock access',brand_label:'Nova Auth Rewards',logo_url:'',background_url:'',accent_color:'#6d4aff',background_shade:62,key_duration_hours:72,max_keys_per_visitor:1,cooldown_hours:24,max_key_time_hours:720,allow_extensions:false,block_bypass_attempts:true,allow_reset:false,country_blocks:[],script_ids:[]}; const v={...defaults,...g}; const share=g?`https://scripthub.online/reward/${g.slug}`:'';
  return `<section class="page rewards-page"><div class="page-heading"><div><p class="eyebrow">Temporary access</p><h1>Reward links</h1><p class="subheading">Connect providers, choose key duration, then share one Nova Auth link.</p></div><label class="project-picker">Project<select id="reward-project">${state.projects.map(item=>`<option value="${item.id}" ${item.id===project.id?'selected':''}>${escapeHtml(item.name)}</option>`).join('')}</select></label></div>${share?`<article class="panel reward-share"><div><small>Main reward · ${state.rewardSteps.length} step${state.rewardSteps.length===1?'':'s'}</small><code>${share}</code></div><button class="button secondary" data-copy="${share}">${icon('copy',14)} Copy link</button><a class="button primary" href="${share}" target="_blank" rel="noopener">Open gateway ${icon('arrow',14)}</a></article>`:''}<form id="reward-gateway-form" class="reward-layout"><article class="panel"><div class="panel-heading"><div><h2>Gateway appearance</h2><p>Use this project’s own identity.</p></div><label class="switch-label"><input type="checkbox" name="enabled" ${v.enabled?'checked':''}> Public</label></div><div class="reward-preview" style="--preview-accent:${v.accent_color};${v.background_url?`background-image:linear-gradient(rgb(20 17 34/${v.background_shade}%),rgb(20 17 34/${v.background_shade}%)),url('${escapeHtml(v.background_url)}')`:''}"><span>${escapeHtml(v.brand_label)}</span><strong>${escapeHtml(project.name)}</strong></div><div class="stack-form"><label>Gateway title<input name="title" value="${escapeHtml(v.title)}" required></label><label>Brand label<input name="brandLabel" value="${escapeHtml(v.brand_label)}" required></label><div class="form-grid"><label>Main logo URL<input name="logoUrl" type="url" value="${escapeHtml(v.logo_url||'')}" placeholder="https://…/logo.png"></label><label>Background URL<input name="backgroundUrl" type="url" value="${escapeHtml(v.background_url||'')}" placeholder="https://…/background.webp"></label></div><div class="form-grid"><label>Accent color<input name="accentColor" type="color" value="${v.accent_color}"></label><label>Background shade <output>${v.background_shade}%</output><input name="backgroundShade" type="range" min="0" max="95" value="${v.background_shade}"></label></div></div></article><article class="panel"><div class="panel-heading"><div><h2>Rules & key scope</h2><p>Abuse limits are enforced on the server.</p></div></div><div class="stack-form"><label>Scripts that receive access<select name="scriptIds" multiple size="${Math.max(3,Math.min(6,state.currentScripts.length||3))}">${state.currentScripts.map(script=>`<option value="${script.id}" ${v.script_ids?.includes(script.id)?'selected':''}>${escapeHtml(script.name)}</option>`).join('')}</select></label><div class="form-grid"><label>Key duration (hours)<input type="number" name="keyDurationHours" min="1" max="8760" value="${v.key_duration_hours}"></label><label>Max keys per visitor<input type="number" name="maxKeys" min="1" max="20" value="${v.max_keys_per_visitor}"></label><label>Cooldown (hours)<input type="number" name="cooldownHours" min="0" max="8760" value="${v.cooldown_hours}"></label><label>Max key time (hours)<input type="number" name="maxKeyTime" min="0" max="87600" value="${v.max_key_time_hours}"></label></div><label>Blocked countries<input name="countryBlocks" value="${escapeHtml((v.country_blocks||[]).join(', '))}" placeholder="US, BR"></label><label class="switch-label"><input type="checkbox" name="allowExtensions" ${v.allow_extensions?'checked':''}> Allow extensions</label><label class="switch-label"><input type="checkbox" name="blockBypass" ${v.block_bypass_attempts?'checked':''}> Block obvious bypass attempts for 24 hours</label><label class="switch-label"><input type="checkbox" name="allowReset" ${v.allow_reset?'checked':''}> Allow browser binding reset</label><button class="button primary" type="submit">Save reward gateway</button></div></article></form><article class="panel reward-steps"><div class="panel-heading"><div><h2>Provider steps</h2><p>Linkvertise, Work.ink, and LootLabs are verified server-side.</p></div><button class="button primary" data-action="open-reward-step" ${g?'':'disabled'}>${icon('plus',14)} Add step</button></div>${state.rewardSteps.length?`<div class="step-list">${state.rewardSteps.map(step=>`<div><span class="step-number">${step.step_position}</span><span><b>${escapeHtml(step.name)}</b><small>${escapeHtml(step.provider)} · ${step.credential_configured?'Credential saved':'No credential required/saved'}</small></span><code>${share}/callback/${step.id}</code><button class="icon-button" data-delete-reward-step="${step.id}" aria-label="Delete step">×</button></div>`).join('')}</div>`:'<p class="empty-copy">Save the gateway, then add the provider steps visitors must complete.</p>'}</article>${state.rewardStepOpen?`<div class="modal-backdrop"><article class="panel modal-card"><div class="panel-heading"><div><h2>Add reward step</h2><p>Credentials are encrypted before storage.</p></div><button class="icon-button" data-action="close-reward-step">×</button></div><form id="reward-step-form" class="stack-form"><label>Step name<input name="name" value="Main reward" required></label><div class="form-grid"><label>Provider<select name="provider"><option value="LINKVERTISE">Linkvertise</option><option value="WORKINK">Work.ink</option><option value="LOOTLABS">LootLabs</option></select></label><label>Step order<input name="position" type="number" min="1" max="20" value="${state.rewardSteps.length+1}" required></label></div><label>Provider link<input name="providerUrl" type="url" placeholder="https://…" required></label><label>Provider secret / anti-bypass token<input name="credential" autocomplete="new-password" placeholder="Encrypted at rest"></label><p class="empty-copy">Linkvertise: anti-bypass token. Work.ink: leave blank. LootLabs: callback secret placed in your postback URL.</p><button class="button primary" type="submit">Save step</button></form></article></div>`:''}</section>`;
}

function genericPage() { return ({ keys:globalKeysPage,obfuscator:obfuscatorPage,rewards:rewardPage,discord:discordPage,docs:docsPage,api:apiPage,changelog:changelogPage,profile:profilePage }[state.route]||dashboardPage)(); }
function denied() { return `<section class="page"><article class="panel access-denied"><span class="admin-icon">${icon('shield',28)}</span><h1>Administrator access required</h1><p>This page is available only to verified Nova Auth super administrators.</p><button class="button secondary" data-route="dashboard">Return to dashboard</button></article></section>`; }

function authLayout(content) { return `<div class="auth-layout"><header class="auth-header">${brand()}<div>${state.route === 'sign-in' ? 'New to Nova Auth? <button data-route="sign-up">Create account</button>' : state.route === 'sign-up' ? 'Already have an account? <button data-route="sign-in">Sign in</button>' : '<button data-route="plans">View plans</button>'}</div></header><main class="auth-main">${content}</main><footer><span>© 2026 Nova Auth</span><span>Secure delivery for script developers</span></footer></div>`; }
function setupPage() { return `<section class="auth-card setup-card"><img src="/public/novaauth/logo.png" alt=""/><p class="eyebrow">Configuration required</p><h1>Connect Nova Auth to Supabase</h1><p>Add the public Supabase URL and publishable key to the existing environment configuration, then apply the Nova Auth migration before creating accounts.</p><code>NEXT_PUBLIC_SUPABASE_URL=…<br/>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=…</code></section>`; }
function signInPage() { return authLayout(`<section class="auth-card"><img src="/public/novaauth/logo.png" alt="Nova Auth"/><p class="eyebrow">Welcome back</p><h1>Sign in to Nova Auth</h1><p>Use your secure Nova Auth account to continue.</p><form id="sign-in-form" class="stack-form"><label>Email<input name="email" type="email" autocomplete="email" required /></label><label>Password<input name="password" type="password" autocomplete="current-password" required /></label><button class="button primary wide" type="submit">Sign in</button></form><div class="auth-divider"><span>or</span></div><button class="button secondary wide" data-action="discord-signin">${icon('discord',17)} Continue with Discord</button><div class="auth-links"><button data-route="forgot-password">Forgot password?</button><button data-route="sign-up">Create account</button></div></section>`); }
function signUpPage() { return authLayout(`<section class="auth-card"><img src="/public/novaauth/logo.png" alt="Nova Auth"/><p class="eyebrow">Get started</p><h1>Create your Nova Auth account</h1><p>Every new account begins on the Free plan. A plan key is optional.</p><form id="sign-up-form" class="stack-form"><label>Display name<input name="displayName" autocomplete="name" minlength="2" maxlength="64" required /></label><label>Email<input name="email" type="email" autocomplete="email" required /></label><label>Password<input name="password" type="password" autocomplete="new-password" minlength="12" required /></label><label>Confirm password<input name="confirmPassword" type="password" autocomplete="new-password" minlength="12" required /></label><button class="button primary wide" type="submit">Create account</button></form><div class="auth-divider"><span>or</span></div><button class="button secondary wide" data-action="discord-signin">${icon('discord',17)} Continue with Discord</button></section>`); }
function forgotPage() { return authLayout(`<section class="auth-card"><p class="eyebrow">Account recovery</p><h1>Reset your password</h1><p>We’ll send a secure recovery link to your email address.</p><form id="forgot-password-form" class="stack-form"><label>Email<input name="email" type="email" autocomplete="email" required /></label><button class="button primary wide" type="submit">Send recovery link</button></form><div class="auth-links"><button data-route="sign-in">Back to sign in</button></div></section>`); }
function resetPage() { return authLayout(`<section class="auth-card"><p class="eyebrow">Set a new password</p><h1>Secure your account</h1><p>Choose a password with at least 12 characters.</p><form id="reset-password-form" class="stack-form"><label>New password<input name="password" type="password" autocomplete="new-password" minlength="12" required /></label><label>Confirm password<input name="confirmPassword" type="password" autocomplete="new-password" minlength="12" required /></label><button class="button primary wide" type="submit">Update password</button></form></section>`); }
function verifyPage() { const email = state.session?.user?.email || ''; return authLayout(`<section class="auth-card"><span class="auth-icon">${icon('check',25)}</span><p class="eyebrow">Verify your email</p><h1>Check your inbox</h1><p>We sent a verification link${email ? ` to ${escapeHtml(email)}` : ''}. Open it, then return to sign in.</p><button class="button secondary wide" data-action="resend-verification" ${email ? '' : 'disabled'}>Resend verification email</button><div class="auth-links"><button data-route="sign-in">Back to sign in</button></div></section>`); }
function oauthPage() { return authLayout(`<section class="auth-card"><span class="auth-icon">${icon('discord',25)}</span><p class="eyebrow">Discord connection</p><h1>Finishing secure sign-in</h1><p>Nova Auth is confirming your session. You will be redirected automatically.</p></section>`); }

function content() {
  if (!state.ready) return '<div class="loading-state"><img src="/public/novaauth/logo.png" alt=""/><span>Loading your secure session…</span></div>';
  if (!hasSupabaseConfig) return authLayout(setupPage());
  if (isPrivate() && !state.session) { history.replaceState({}, '', `${appPath('sign-in')}?next=${encodeURIComponent(state.route)}`); state.route = 'sign-in'; return signInPage(); }
  if (isPrivate() && state.session && state.databaseError) return authLayout(`<section class="auth-card setup-card"><span class="auth-icon">${icon('alert',25)}</span><p class="eyebrow">Database migration required</p><h1>Finish Nova Auth setup</h1><p>The account session is valid, but the Nova Auth database foundation has not been applied yet.</p>${notice(state.databaseError)}<button class="button secondary" data-action="sign-out">Log out</button></section>`);
  if (isPrivate() && state.profile && !state.profile.email_verified) { history.replaceState({}, '', appPath('verify-email')); state.route = 'verify-email'; return verifyPage(); }
  if (state.route === 'sign-in') return signInPage();
  if (state.route === 'sign-up') return signUpPage();
  if (state.route === 'forgot-password') return forgotPage();
  if (state.route === 'reset-password') return resetPage();
  if (state.route === 'verify-email') return verifyPage();
  if (state.route === 'oauth-callback') return oauthPage();
  if (state.route === 'plans') return state.session ? shell(plansPage()) : plansPage();
  if (state.route === 'dashboard') return shell(dashboardPage());
  if (state.route === 'projects') return shell(projectsPage());
  const parts = projectRoute();
  if (parts.length >= 2) {
    const [projectId, section, scriptId] = [parts[1], parts[2], parts[3]];
    if (!section) return shell(projectPage(projectId));
    if (section === 'scripts' && !scriptId) return shell(projectScriptsPage(projectId));
    if (section === 'scripts' && scriptId === 'new') return shell(newScriptPage(projectId));
    if (section === 'scripts' && scriptId) return shell(scriptPage(projectId, scriptId));
    if (section === 'keys') return shell(projectKeysPage(projectId));
    if (section === 'executions') return shell(projectExecutionsPage(projectId));
    if (section === 'webhooks') return shell(projectWebhooksPage(projectId));
    if (section === 'settings') return shell(projectSettingsPage(projectId));
  }
  if (state.route === 'settings') return shell(settingsPage());
  if (state.route === 'admin') return shell(adminPage());
  if (state.route === 'admin/plan-keys') return shell(adminKeysPage());
  return shell(genericPage());
}
function render() { app.innerHTML = content(); bind(); }
function formMessage(form, message, type = 'error') { form.querySelector('.form-notice')?.remove(); form.insertAdjacentHTML('afterbegin', notice(message, type)); }
async function loadKeys() { if (!isAdmin()) return; try { state.planKeys = await listPlanKeys(); render(); } catch (error) { toast(error.message || 'Could not load activation keys.', 'error'); } }

function bind() {
  injectDeliveryPanel();
  injectProjectPanels();
  document.querySelectorAll('[data-route]').forEach(el => el.addEventListener('click', event => { event.preventDefault(); navigate(el.dataset.route); }));
  document.querySelectorAll('[data-copy]').forEach(el => el.addEventListener('click', async () => { await navigator.clipboard.writeText(el.dataset.copy); toast('Copied to clipboard.'); }));
  document.querySelector('[data-action="link-discord"]')?.addEventListener('click', async event => { event.currentTarget.disabled = true; const { error } = await linkDiscordIdentity(); if (error) { event.currentTarget.disabled = false; toast(error.message || 'Discord connection could not be started.', 'error'); } });
  document.querySelector('#reward-project')?.addEventListener('change', event => { state.rewardProjectId = event.currentTarget.value; state.rewardGateway = null; state.rewardSteps = []; render(); void hydrateProjectRoute(); });
  document.querySelector('[data-action="open-reward-step"]')?.addEventListener('click', () => { state.rewardStepOpen = true; render(); });
  document.querySelector('[data-action="close-reward-step"]')?.addEventListener('click', () => { state.rewardStepOpen = false; render(); });
  document.querySelector('input[name="backgroundShade"]')?.addEventListener('input', event => { event.currentTarget.closest('label')?.querySelector('output')?.replaceChildren(`${event.currentTarget.value}%`); });
  document.querySelector('#reward-gateway-form')?.addEventListener('submit', async event => {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); const button = form.querySelector('button[type="submit"]'); button.disabled = true;
    try {
      await saveRewardGateway(state.rewardProjectId, { enabled:data.get('enabled')==='on',title:String(data.get('title')).trim(),brandLabel:String(data.get('brandLabel')).trim(),logoUrl:String(data.get('logoUrl')).trim(),backgroundUrl:String(data.get('backgroundUrl')).trim(),accentColor:String(data.get('accentColor')),backgroundShade:Number(data.get('backgroundShade')),keyDurationHours:Number(data.get('keyDurationHours')),maxKeysPerVisitor:Number(data.get('maxKeys')),cooldownHours:Number(data.get('cooldownHours')),maxKeyTimeHours:Number(data.get('maxKeyTime')),allowExtensions:data.get('allowExtensions')==='on',blockBypassAttempts:data.get('blockBypass')==='on',allowReset:data.get('allowReset')==='on',countryBlocks:String(data.get('countryBlocks')).split(',').map(value=>value.trim().toUpperCase()).filter(Boolean),scriptIds:data.getAll('scriptIds') });
      toast('Reward gateway saved.'); await hydrateProjectRoute();
    } catch(error) { formMessage(form,error.message||'Could not save reward gateway.'); button.disabled=false; }
  });
  document.querySelector('#reward-step-form')?.addEventListener('submit', async event => {
    event.preventDefault(); const form=event.currentTarget; const data=new FormData(form); const provider=String(data.get('provider')); const secret=String(data.get('credential')).trim();
    if(provider!=='WORKINK'&&!secret) return formMessage(form,provider==='LINKVERTISE'?'Add the Linkvertise anti-bypass token.':'Add the LootLabs callback secret.');
    const credential=provider==='LINKVERTISE'?{antiBypassToken:secret}:provider==='LOOTLABS'?{callbackSecret:secret}:null; const button=form.querySelector('button[type="submit"]'); button.disabled=true;
    try { await rewardAdminOperation({action:'save-step',gatewayId:state.rewardGateway.id,position:Number(data.get('position')),name:String(data.get('name')).trim(),provider,providerUrl:String(data.get('providerUrl')).trim(),credential}); state.rewardStepOpen=false; toast('Reward step connected.'); await hydrateProjectRoute(); } catch(error){formMessage(form,error.message||'Could not save reward step.');button.disabled=false;}
  });
  document.querySelectorAll('[data-delete-reward-step]').forEach(button=>button.addEventListener('click',async()=>{if(!confirm('Delete this reward step?'))return;button.disabled=true;try{await rewardAdminOperation({action:'delete-step',stepId:button.dataset.deleteRewardStep});toast('Reward step deleted.');await hydrateProjectRoute();}catch(error){toast(error.message||'Could not delete reward step.','error');button.disabled=false;}}));
  document.querySelector('[data-action="protect-latest"]')?.addEventListener('click', async event => { const version=[...state.currentVersions].sort((a,b)=>(Number(b.version_number)||0)-(Number(a.version_number)||0))[0]; if(!version)return; const button=event.currentTarget; button.disabled=true; button.textContent='Building…'; try { const result=await sourceOperation({action:'protect-version',scriptId:state.currentScript.id,versionId:version.id,publish:true}); toast(`Protected and published build ${result.build.build_number} from version ${version.version_number}.`); await hydrateProjectRoute(); } catch(error){toast(error.message||'Protection build failed.','error');button.disabled=false;button.textContent='Protect latest';} });
  document.querySelector('[data-action="toggle-nav"]')?.addEventListener('click', () => { state.mobileNav = !state.mobileNav; render(); });
  document.querySelector('[data-action="account-menu"]')?.addEventListener('click', () => { state.accountOpen = !state.accountOpen; render(); });
  document.querySelectorAll('[data-action="toggle-theme"]').forEach(el => el.addEventListener('click', async () => { const order = ['SYSTEM','PEARL_WHITE','CHARCOAL']; const current = normalizeThemePreference(state.profile?.theme_preference || localStorage.getItem('nova-theme') || 'SYSTEM'); const next = order.includes(current) ? order[(order.indexOf(current) + 1) % order.length] : 'SYSTEM'; try { if (state.profile) { await updateProfilePreferences({ theme_preference: next }); state.profile.theme_preference = next; } applyTheme(next); render(); } catch (error) { toast(error.message || 'Could not save the theme preference.', 'error'); } }));
  document.querySelectorAll('[data-theme-choice]').forEach(el => el.addEventListener('click', async () => { const next = normalizeThemePreference(el.dataset.themeChoice); try { await updateProfilePreferences({ theme_preference: next }); state.profile.theme_preference = next; applyTheme(next); render(); toast(`${themeLabel(next)} theme applied.`); } catch (error) { toast(error.message || 'Could not save appearance.', 'error'); } }));
  document.querySelectorAll('[data-action="sign-out"]').forEach(el => el.addEventListener('click', async () => { await supabase.auth.signOut(); state.session = null; state.profile = null; state.entitlements = null; navigate('sign-in', true); }));
  document.querySelector('[data-action="search"]')?.addEventListener('click', () => { state.searchOpen=true; render(); document.querySelector('#workspace-search')?.focus(); });
  document.querySelector('[data-action="close-search"]')?.addEventListener('click', () => { state.searchOpen=false; render(); });
  document.querySelector('#workspace-search')?.addEventListener('input', event => { const query=event.currentTarget.value.trim().toLowerCase(); document.querySelectorAll('[data-search-item]').forEach(item=>item.hidden=query&&!item.dataset.searchItem.includes(query)); });
  document.querySelector('[data-action="discord-signin"]')?.addEventListener('click', async () => { const button = document.querySelector('[data-action="discord-signin"]'); button.disabled = true; const { error } = await signInWithDiscord(); if (error) { button.disabled = false; toast(error.message || 'Discord sign-in could not be started.', 'error'); } });
  document.querySelector('[data-action="resend-verification"]')?.addEventListener('click', async () => { const { error } = await resendVerification(state.session?.user?.email); if (error) toast(error.message || 'Could not resend verification.', 'error'); else toast('Verification email sent.'); });
  document.querySelector('#sign-in-form')?.addEventListener('submit', async event => { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); const button = form.querySelector('button[type="submit"]'); button.disabled = true; const { error } = await signIn({ email: data.get('email').trim(), password: data.get('password') }); if (error) { formMessage(form, error.message === 'Invalid login credentials' ? 'Incorrect email or password.' : error.message); button.disabled = false; return; } await refreshIdentity(); navigate('dashboard', true); });
  document.querySelector('#sign-up-form')?.addEventListener('submit', async event => { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); const displayName = data.get('displayName').trim(); const password = data.get('password'); if (displayName.length < 2) return formMessage(form, 'Display name must contain at least 2 characters.'); if (password.length < 12) return formMessage(form, 'Use a password with at least 12 characters.'); if (password !== data.get('confirmPassword')) return formMessage(form, 'Passwords do not match.'); const button = form.querySelector('button[type="submit"]'); button.disabled = true; const { data: result, error } = await signUp({ displayName, email: data.get('email').trim(), password }); if (error) { formMessage(form, error.message); button.disabled = false; return; } if (result.session) { await refreshIdentity(); navigate('dashboard', true); } else { formMessage(form, 'Account created. Check your email to verify it before signing in.', 'success'); button.disabled = false; } });
  document.querySelector('#forgot-password-form')?.addEventListener('submit', async event => { event.preventDefault(); const form = event.currentTarget; const button = form.querySelector('button[type="submit"]'); button.disabled = true; const { error } = await sendPasswordReset(new FormData(form).get('email').trim()); formMessage(form, error ? error.message : 'If an account exists for that email, a recovery link has been sent.', error ? 'error' : 'success'); button.disabled = false; });
  document.querySelector('#reset-password-form')?.addEventListener('submit', async event => { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); if (data.get('password') !== data.get('confirmPassword')) return formMessage(form, 'Passwords do not match.'); const { error } = await updatePassword(data.get('password')); if (error) return formMessage(form, error.message); formMessage(form, 'Password updated. You can now continue securely.', 'success'); setTimeout(() => navigate('dashboard', true), 850); });
  document.querySelector('#profile-form')?.addEventListener('submit', async event => { event.preventDefault(); const form = event.currentTarget; const displayName = new FormData(form).get('displayName').trim(); if (displayName.length < 2) return formMessage(form, 'Display name must contain at least 2 characters.'); try { await updateProfilePreferences({ display_name: displayName }); state.profile.display_name = displayName; toast('Profile saved.'); render(); } catch (error) { formMessage(form, error.message || 'Could not save profile.'); } });
  document.querySelector('#redeem-form')?.addEventListener('submit', async event => { event.preventDefault(); const form = event.currentTarget; const button = form.querySelector('button[type="submit"]'); button.disabled = true; try { const result = await redeemPlanKey(new FormData(form).get('activationKey').trim()); if (!result?.success) { formMessage(form, result?.message || 'That activation key could not be redeemed.'); button.disabled = false; return; } await refreshIdentity(); toast(`${formatPlan(result.plan)} is now active.`); render(); } catch (error) { formMessage(form, error.message || 'Could not redeem activation key.'); button.disabled = false; } });
  document.querySelector('#plan-key-form')?.addEventListener('submit', async event => { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); const button = form.querySelector('button[type="submit"]'); button.disabled = true; try { const generated = await generatePlanKeys({ plan: data.get('plan'), durationDays: data.get('duration') ? Number(data.get('duration')) : null, quantity: Number(data.get('quantity')), maxRedemptions: Number(data.get('maxRedemptions')), keyExpiresAt: data.get('keyExpiresAt') ? new Date(data.get('keyExpiresAt')).toISOString() : null, note: data.get('note').trim() }); document.querySelector('#generated-key-output').innerHTML = `<div class="plaintext-keys">${generated.map(item => `<div><code>${escapeHtml(item.activation_key)}</code><button class="icon-button" data-copy-key="${escapeHtml(item.activation_key)}" aria-label="Copy key">${icon('copy',15)}</button></div>`).join('')}</div>`; document.querySelectorAll('[data-copy-key]').forEach(copy => copy.addEventListener('click', async () => { await navigator.clipboard.writeText(copy.dataset.copyKey); toast('Activation key copied.'); })); state.planKeys = await listPlanKeys(); document.querySelector('#admin-key-list').innerHTML = keyRows(); toast(`${generated.length} activation key${generated.length === 1 ? '' : 's'} generated.`); } catch (error) { formMessage(form, error.message || 'Could not generate activation keys.'); } finally { button.disabled = false; } });
  document.querySelector('[data-action="open-project-create"]')?.addEventListener('click', () => { state.createProjectOpen = true; render(); });
  document.querySelector('[data-action="close-project-create"]')?.addEventListener('click', () => { state.createProjectOpen = false; render(); });
  document.querySelector('#create-project-form')?.addEventListener('submit', async event => { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); const button = form.querySelector('button[type="submit"]'); button.disabled = true; try { const project = await createProject(String(data.get('name')).trim(), String(data.get('description')).trim()); state.createProjectOpen = false; state.projects = await listProjects(); toast('Project created.'); navigate(`projects/${project.id}`, true); } catch (error) { formMessage(form, error.message === 'PROJECT_LIMIT_REACHED' ? `Project limit reached. Your ${formatPlan(state.profile.plan)} plan allows ${getLimit(state.entitlements, 'projects')} project(s).` : error.message || 'Could not create project.'); button.disabled = false; } });
  document.querySelector('[data-action="source-file"]')?.addEventListener('change', async event => { const file = event.currentTarget.files?.[0]; if (!file) return; if (file.size > 1048576) return toast('Source files must be 1 MB or smaller.', 'error'); const sourceField = document.querySelector('textarea[name="source"]'); if (sourceField) sourceField.value = await file.text(); });
  document.querySelector('#create-script-form')?.addEventListener('submit', async event => { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); const button = form.querySelector('button[type="submit"]'); button.disabled = true; try { const result = await sourceOperation({ action: 'create-script', projectId: state.currentProject.id, name: String(data.get('name')).trim(), description: String(data.get('description')).trim(), protectionProfile: data.get('protectionProfile'), licensingMode: data.get('licensingMode'), source: data.get('source') }); toast('Script saved as version 1.'); navigate(`projects/${state.currentProject.id}/scripts/${result.script.id}`, true); } catch (error) { formMessage(form, error.message || 'Could not create script.'); button.disabled = false; } });
  document.querySelector('[data-action="view-source"]')?.addEventListener('click', async event => { const button = event.currentTarget; button.disabled = true; try { const result = await sourceOperation({ action: 'get-source', scriptId: state.currentScript.id, versionId: button.dataset.versionId }); const editor = document.querySelector('#script-source'); editor.value = result.source; editor.focus(); toast('Encrypted source loaded.'); } catch (error) { toast(error.message || 'Could not load source.', 'error'); } finally { button.disabled = false; } });
  document.querySelector('[data-action="view-latest-source"]')?.addEventListener('click', () => { const latest = state.currentVersions[0]; if (!latest) return toast('No saved source version is available.', 'error'); document.querySelector(`[data-version-id="${latest.id}"][data-action="view-source"]`)?.click(); });
  document.querySelector('[data-action="save-source"]')?.addEventListener('click', async event => { const source = document.querySelector('#script-source')?.value || ''; const button = event.currentTarget; if (!source.trim()) return toast('Load or paste source before saving.', 'error'); button.disabled = true; try { const result = await sourceOperation({ action: 'save-version', scriptId: state.currentScript.id, source }); if(state.currentScript.auto_protect){await sourceOperation({action:'protect-version',scriptId:state.currentScript.id,versionId:result.version.id,publish:state.currentScript.auto_publish});toast(`Version ${result.version.version_number} protected${state.currentScript.auto_publish?' and published':''}.`);}else toast(`Version ${result.version.version_number} created.`); await hydrateProjectRoute(); } catch (error) { toast(error.message || 'Could not create a new version.', 'error'); } finally { button.disabled = false; } });
  document.querySelector('[data-action="restore-version"]')?.addEventListener('click', async event => { const button = event.currentTarget; if (!confirm('Restore this source as a new version? Existing history will remain unchanged.')) return; button.disabled = true; try { const result = await sourceOperation({ action: 'restore-version', scriptId: state.currentScript.id, versionId: button.dataset.versionId }); toast(`Restored as version ${result.version.version_number}.`); await hydrateProjectRoute(); } catch (error) { toast(error.message || 'Could not restore this version.', 'error'); } finally { button.disabled = false; } });
  document.querySelector('[data-action="scroll-versions"]')?.addEventListener('click', () => document.querySelector('#versions')?.scrollIntoView({ behavior: 'smooth' }));
  document.querySelector('[data-action="scroll-builds"]')?.addEventListener('click', () => document.querySelector('#builds')?.scrollIntoView({ behavior: 'smooth' }));
  document.querySelector('#delivery-settings-form')?.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const button = form.querySelector('button[type="submit"]');
    const gameValues = String(data.get('allowedGameIds') || '').split(',').map(value => value.trim()).filter(Boolean);
    if (gameValues.some(value => !/^\d+$/.test(value) || Number(value) <= 0)) return formMessage(form, 'Game restrictions must be positive numeric universe IDs separated by commas.');
    button.disabled = true;
    try {
      const fixedRequireKey = state.currentScript.licensing_mode === 'KEY_REQUIRED' ? true : state.currentScript.licensing_mode === 'KEYLESS' ? false : data.get('requireKey') === 'on';
      await updateScriptDelivery(state.currentScript.id, { enabled: data.get('enabled') === 'on', requireKey: fixedRequireKey, killswitch: data.get('killswitch') === 'on', allowedGameIds: gameValues.map(Number) });
      toast('Delivery policy saved.');
      await hydrateProjectRoute();
    } catch (error) { formMessage(form, error.message || 'Could not update delivery policy.'); button.disabled = false; }
  });
  document.querySelectorAll('[data-build-action]').forEach(button => button.addEventListener('click', async () => {
    const action = button.dataset.buildAction;
    if (action === 'REVOKE' && !confirm('Revoke this immutable build? A revoked build cannot be published again.')) return;
    if (action === 'PUBLISH' && !confirm('Publish this build? The current build will be superseded, and new sessions will use this one.')) return;
    button.disabled = true;
    try {
      if (action === 'PUBLISH') await publishBuild(button.dataset.buildId); else await revokeBuild(button.dataset.buildId);
      toast(action === 'PUBLISH' ? 'Build published.' : 'Build revoked.');
      await hydrateProjectRoute();
    } catch (error) { toast(error.message || 'Could not update the build.', 'error'); button.disabled = false; }
  }));
  document.querySelector('[data-action="script-settings"]')?.addEventListener('click', () => { const panel = document.querySelector('#script-settings'); panel.hidden = !panel.hidden; panel.scrollIntoView({ behavior: 'smooth' }); });
  document.querySelector('#script-settings-form')?.addEventListener('submit', async event => { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); const button = form.querySelector('button[type="submit"]'); button.disabled = true; try { await updateScript(state.currentScript.id, { name: String(data.get('name')).trim(), description: String(data.get('description')).trim(), enabled: data.get('enabled') === 'on', protectionProfile: data.get('protectionProfile'), licensingMode: data.get('licensingMode'), autoProtect: data.get('autoProtect') === 'on', autoPublish: data.get('autoPublish') === 'on' }); toast('Script settings saved.'); await hydrateProjectRoute(); } catch (error) { formMessage(form, error.message || 'Could not update the script.'); button.disabled = false; } });
  document.querySelector('[data-action="delete-script"]')?.addEventListener('click', async () => { if (!confirm('Delete this script? Its source history will remain retained but inaccessible.')) return; try { await deleteScript(state.currentScript.id); toast('Script deleted.'); navigate(`projects/${state.currentProject.id}/scripts`, true); } catch (error) { toast(error.message || 'Could not delete script.', 'error'); } });
  document.querySelector('#project-settings-form')?.addEventListener('submit', async event => { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); const button = form.querySelector('button[type="submit"]'); button.disabled = true; try { await updateProject(state.currentProject.id, { name: String(data.get('name')).trim(), description: String(data.get('description')).trim(), enabled: data.get('enabled') === 'on' }); state.projects = await listProjects(); toast('Project settings saved.'); navigate(`projects/${state.currentProject.id}`, true); } catch (error) { formMessage(form, error.message || 'Could not update project.'); button.disabled = false; } });
  document.querySelector('#project-webhooks-form')?.addEventListener('submit', async event => { event.preventDefault(); const form=event.currentTarget; const data=new FormData(form); const button=form.querySelector('button[type="submit"]'); button.disabled=true; try{state.currentWebhooks=await updateProjectWebhooks(state.currentProject.id,{enabled:data.get('enabled')==='on',logsUrl:String(data.get('logsUrl')).trim(),alertUrl:String(data.get('alertUrl')).trim()});toast('Project webhooks saved.');render();}catch(error){formMessage(form,error.message||'Could not save webhooks.');button.disabled=false;} });
  document.querySelector('[data-action="delete-project"]')?.addEventListener('click', async () => { if (!confirm('Delete this project? It will be archived and all workspace access will end.')) return; try { await deleteProject(state.currentProject.id); state.projects = await listProjects(); toast('Project deleted.'); navigate('projects', true); } catch (error) { toast(error.message || 'Could not delete project.', 'error'); } });
  document.querySelector('#generate-script-key-form')?.addEventListener('submit', async event => { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); const button = form.querySelector('button[type="submit"]'); const duration = data.get('duration') === 'custom' ? Number(data.get('customDays')) * 86400 : data.get('duration') ? Number(data.get('duration')) : null; button.disabled = true; try { const key = await generateScriptKey(state.currentProject.id, { scriptIds: data.getAll('scriptIds'), durationSeconds: duration, maxDevices: data.get('maxDevices') ? Number(data.get('maxDevices')) : null, maxExecutions: data.get('maxExecutions') ? Number(data.get('maxExecutions')) : null, discordId: String(data.get('discordId')).trim(), note: String(data.get('note')).trim() }); state.generatedScriptKey = key.script_key; toast('Script license key generated. Copy it now.'); await hydrateProjectRoute(); } catch (error) { formMessage(form, error.message === 'SCRIPT_KEY_LIMIT_REACHED' ? 'Script key limit reached for this plan.' : error.message || 'Could not generate script key.'); button.disabled = false; } });
  document.querySelector('select[name="duration"]')?.addEventListener('change', event => { document.querySelector('.custom-duration').hidden = event.currentTarget.value !== 'custom'; });
  document.querySelector('[data-action="copy-generated-script-key"]')?.addEventListener('click', async () => { await navigator.clipboard.writeText(state.generatedScriptKey); toast('Script key copied.'); });
  document.querySelector('[data-action="copy-loader"]')?.addEventListener('click', async event => { await navigator.clipboard.writeText(event.currentTarget.dataset.loaderCommand); toast('Loader command copied.'); });
  document.querySelectorAll('[data-key-action]').forEach(button => button.addEventListener('click', async () => { const action = button.dataset.keyAction; if (action === 'REVOKE' && !confirm('Revoke this script key permanently?')) return; if (action === 'DELETE' && !confirm('Delete this script key? This cannot be undone.')) return; if (action === 'RESET_DEVICES' && !confirm('Reset this key’s HWID binding? The next device to use it will become bound.')) return; let expiresAt = null; if (action === 'EXTEND') { const days = Number(prompt('New total expiry in days from now (1–36500):', '30')); if (!Number.isInteger(days) || days < 1 || days > 36500) return toast('Enter a whole number between 1 and 36500.', 'error'); expiresAt = new Date(Date.now() + days * 86400000).toISOString(); } button.disabled = true; try { await updateScriptKey(button.dataset.keyId, action, expiresAt); toast(action === 'EXTEND' ? 'Key expiry updated.' : action === 'RESET_DEVICES' ? 'HWID binding reset.' : `Key ${action.toLowerCase()}d.`); await hydrateProjectRoute(); } catch (error) { toast(error.message || 'Could not update key.', 'error'); button.disabled = false; } }));
  document.querySelector('[data-action="reload-keys"]')?.addEventListener('click', loadKeys);
  document.querySelectorAll('[data-obf-preset]').forEach(button => button.addEventListener('click', () => {
    if (button.disabled) return;
    state.obf.preset = button.dataset.obfPreset;
    state.obf.opts = { ...PRESETS[state.obf.preset].options };
    render();
  }));
  document.querySelectorAll('[data-obf-opt]').forEach(el => el.addEventListener('change', () => {
    const key = el.dataset.obfOpt;
    obfCollectOptions();
    render();
    const restore = document.querySelector(`[data-obf-opt="${key}"]`);
    if (restore && restore !== document.activeElement && (restore.tagName === 'SELECT' || restore.type === 'checkbox')) restore.focus({ preventScroll: true });
  }));
  document.querySelector('#obf-input')?.addEventListener('input', event => { state.obf.input = event.currentTarget.value; });
  document.querySelectorAll('[data-action="obf-run"]').forEach(button => button.addEventListener('click', () => void obfRunLocal()));
  document.querySelector('[data-action="obf-server"]')?.addEventListener('click', () => void obfRunServer());
  document.querySelector('[data-action="obf-sample"]')?.addEventListener('click', () => {
    state.obf.input = 'local greeting = "hello world!"\n\n--!nova-vm\nlocal function calculate(x, y)\n  local total = x + y\n  return total * 2\nend\n\nprint(greeting, calculate(4, 5))';
    state.obf.output = '';
    state.obf.manifest = null;
    state.obf.error = '';
    render();
    toast('Sample loaded. Pick a preset and hit Obfuscate.');
  });
  document.querySelector('[data-action="obf-clear"]')?.addEventListener('click', () => {
    state.obf.input = '';
    state.obf.output = '';
    state.obf.manifest = null;
    state.obf.error = '';
    render();
  });
  document.querySelector('[data-action="obf-file"]')?.addEventListener('change', async event => {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    if (file.size > 1048576) { toast('Files must be 1 MB or smaller.', 'error'); return; }
    state.obf.input = await file.text();
    state.obf.output = '';
    state.obf.manifest = null;
    state.obf.error = '';
    render();
  });
  document.querySelector('[data-action="obf-copy"]')?.addEventListener('click', async () => {
    if (!state.obf.output) return;
    await navigator.clipboard.writeText(state.obf.output);
    toast('Obfuscated output copied.');
  });
  document.querySelector('[data-action="obf-download"]')?.addEventListener('click', () => {
    if (!state.obf.output) return;
    const blob = new Blob([state.obf.output], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `nova-obfuscated-${obfPreset()}.lua`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });
  document.querySelector('#obf-send-form')?.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const projectId = String(data.get('projectId'));
      const name = String(data.get('scriptName')).trim();
      if (name.length < 2) { formMessage(form, 'Script name must contain at least 2 characters.'); button.disabled = false; return; }
      const result = await sourceOperation({ action: 'create-script', projectId, name, description: `Obfuscated in the Obfuscate tab (${obfPreset()} preset).`, protectionProfile: 'MAXIMUM', licensingMode: 'KEY_REQUIRED', source: state.obf.output || state.obf.input });
      state.projects = await listProjects();
      toast('Script saved as version 1. Enable auto-obfuscation in its settings.');
      navigate(`projects/${projectId}/scripts/${result.script.id}`, true);
    } catch (error) {
      formMessage(form, error.message || 'Could not save script.');
      button.disabled = false;
    }
  });
}

window.addEventListener('popstate', () => { state.route = currentRoute(); render(); void hydrateProjectRoute(); });
window.addEventListener('keydown', event => { if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();state.searchOpen=!state.searchOpen;render();if(state.searchOpen)document.querySelector('#workspace-search')?.focus();}else if(event.key==='Escape'&&state.searchOpen){state.searchOpen=false;render();} });
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (document.documentElement.dataset.theme === 'system') applyTheme('SYSTEM'); });
async function handleAuthChange(event, session) {
  if (event === 'SIGNED_OUT') {
    state.session = null;
    state.profile = null;
    state.entitlements = null;
    state.redemptions = [];
    state.ready = true;
    if (isPrivate()) navigate('sign-in', true); else render();
    return;
  }
  await refreshIdentity(session);
  if (state.route === 'oauth-callback' && state.session) navigate('dashboard', true); else { render(); void hydrateProjectRoute(); }
}

async function initialize() {
  state.route = currentRoute();
  render();
  if (hasSupabaseConfig) {
    supabase.auth.onAuthStateChange((event, session) => {
      window.setTimeout(() => { void handleAuthChange(event, session); }, 0);
    });
  }
  await refreshIdentity();
  if (state.route === 'oauth-callback' && state.session) navigate('dashboard', true); else { render(); void hydrateProjectRoute(); }
}
initialize();
