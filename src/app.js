import { db } from './data.js';
import { renderHome } from './components/home.js';
import { renderUpload } from './components/upload.js';
import { renderTrending } from './components/trending.js';
import { renderRules } from './components/rules.js';
import { renderExecutors } from './components/executors.js';
import { renderDocs } from './components/docs.js';
import { renderBeta } from './components/beta.js';
import { renderProfile } from './components/profile.js';
import { renderMod } from './components/mod.js';
import { renderDetail } from './components/detail.js';
import { renderEdit } from './components/edit.js';
import { renderUserProfile } from './components/userprofile.js';
import { renderAuth } from './components/auth.js';
import { renderResetPassword } from './components/resetPassword.js';
import { showConfirm } from './utils/dialogs.js';
import { escapeHtml, safeUrl } from './utils/sanitize.js';
import { safeStorage, safeSessionStorage } from './utils/storage.js';

class App {
  constructor() {
    this.appContainer = document.getElementById('app');
    this._maintenanceHidden = false;
    this.initTheme();
    this.initAnnouncement();
    this.bindEvents();
    void this.handleRoute();
  }

  initTheme() {
    const savedTheme = safeStorage.getItem('sb_theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);
  }

  initAnnouncement() {
    const banner = document.getElementById('announcement-banner');
    const dismissBtn = document.getElementById('announcement-dismiss-btn');
    
    if (!banner || !dismissBtn) return;
    
    dismissBtn.addEventListener('click', () => {
      banner.classList.add('hidden');
    });
    
    this.renderAnnouncement();
  }

  renderAnnouncement() {
    const banner = document.getElementById('announcement-banner');
    const messageEl = document.getElementById('announcement-message');
    
    if (!banner || !messageEl) return;
    
    const config = db.getOwnerConfig();
    const announcement = config?.announcement;
    
    if (!announcement?.enabled || !announcement?.message) {
      banner.classList.add('hidden');
      return;
    }
    
    messageEl.textContent = announcement.message;
    banner.classList.remove('hidden');
  }

  closeNavMenu() {
    const header = document.querySelector('header');
    const burgerBtn = document.getElementById('header-burger-btn');
    header?.classList.remove('nav-open');
    burgerBtn?.setAttribute('aria-expanded', 'false');
  }

  bindEvents() {
    const header = document.querySelector('header');
    const burgerBtn = document.getElementById('header-burger-btn');

    window.addEventListener('popstate', () => {
      this.closeNavMenu();
      void this.handleRoute();
    });
    window.addEventListener('auth-change', () => {
      console.log('[App] auth-change event received');
      void this.updateHeader();
      void this.handleRoute();
    });

    burgerBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = header?.classList.toggle('nav-open');
      burgerBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });

    document.querySelectorAll('.nav-tab').forEach(tab => {
      tab.addEventListener('click', (e) => {
        const route = e.target.closest('.nav-tab').getAttribute('data-route');
        this.navigate(route);
        this.closeNavMenu();
      });
    });

    document.querySelector('.logo-area').addEventListener('click', () => {
      this.navigate('home');
      this.closeNavMenu();
    });

    const notifBtn = document.getElementById('notif-bell-btn');
    const notifDropdown = document.getElementById('notif-dropdown');

    notifBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const user = db.getCurrentUser();
      if (!user) {
        alert("Sign in to your account to view your notifications.");
        return;
      }
      notifDropdown.classList.toggle('show');
      if (notifDropdown.classList.contains('show')) {
        db.markNotificationsRead(user.username);
        this.updateHeader();
        this.renderNotificationsList();
      }
    });

    window.addEventListener('click', () => {
      notifDropdown.classList.remove('show');
      this.closeNavMenu();
    });

    notifDropdown.addEventListener('click', (e) => {
      e.stopPropagation();
    });

    document.getElementById('notif-clear-btn').addEventListener('click', async () => {
      const user = db.getCurrentUser();
      if (user) {
        await db.clearNotifications(user.username);
        this.renderNotificationsList();
        this.updateHeader();
      }
    });
  }

  async updateHeader() {
    const authPending = safeSessionStorage.getItem('sb_auth_pending');
    const user = authPending ? null : db.getCurrentUser();
    const userMenuContainer = document.getElementById('user-menu-container');
    const notifBadge = document.getElementById('notif-count-badge');

    if (user) {
      try {
        await db.refreshNotifications(user.username);
      } catch (e) {
        console.warn('[App] Failed to refresh notifications:', e);
      }
      const unread = db.getNotifications(user.username).filter(n => !n.read).length;
      if (unread > 0) {
        notifBadge.innerText = unread;
        notifBadge.classList.remove('hidden');
      } else {
        notifBadge.classList.add('hidden');
      }
    } else {
      notifBadge.classList.add('hidden');
    }

    if (user) {
      const isStaff = ['Owner', 'Co-Owner', 'Developer', 'Staff', 'Head Admin', 'Trial Staff'].includes(user.rank);
      userMenuContainer.innerHTML = `
        <div class="header-user-wrapper" style="display:flex; align-items:center; gap:10px;">
          ${isStaff ? `<button class="btn btn-secondary btn-sm" id="nav-mod-btn">Console</button>` : ''}
          <div class="user-profile-header-click" id="nav-profile-btn" style="cursor:pointer; display:flex; align-items:center; gap:8px;">
            <img src="${safeUrl(user.avatarUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150')}" style="width:28px; height:28px; border-radius:50%; object-fit:cover; border: 1px solid var(--border-color);" />
            <span style="font-weight:500; font-size:14px; color:var(--text-primary); max-width:80px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(user.username)}</span>
          </div>
          <button class="action-icon-btn" id="logout-btn" title="Sign Out">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
          </button>
        </div>
      `;

      if (isStaff) {
      userMenuContainer.querySelector('#nav-mod-btn').addEventListener('click', () => {
        this.navigate('mod');
        this.closeNavMenu();
      });
      }
      userMenuContainer.querySelector('#nav-profile-btn').addEventListener('click', () => {
        this.navigate('profile');
        this.closeNavMenu();
      });
      userMenuContainer.querySelector('#logout-btn').addEventListener('click', async () => {
        if (await showConfirm('Sign Out', 'Sign out of your session?')) {
          await db.logout();
          window.dispatchEvent(new Event('auth-change'));
          this.navigate('home');
        }
      });
    } else {
      userMenuContainer.innerHTML = `
        <button class="btn btn-primary btn-sm" id="header-login-btn">Sign In</button>
      `;
      userMenuContainer.querySelector('#header-login-btn').addEventListener('click', () => {
        this.navigate('auth');
        this.closeNavMenu();
      });
    }
  }

  renderNotificationsList() {
    const user = db.getCurrentUser();
    const listBody = document.getElementById('notif-list-body');
    if (!user) return;

    const notifs = db.getNotifications(user.username);
    listBody.innerHTML = '';

    if (notifs.length === 0) {
      listBody.innerHTML = `<div class="notif-empty">You're all caught up! No new notifications.</div>`;
      return;
    }

    notifs.forEach(n => {
      const item = document.createElement('div');
      item.className = `notif-item ${n.read ? '' : 'unread'}`;
      
      let messageText = '';
      if (n.type === 'like') {
        messageText = `👍 <strong>${escapeHtml(n.sender)}</strong> gave a thumbs up to your script <strong>"${escapeHtml(n.scriptTitle)}"</strong>!`;
      } else if (n.type === 'dislike') {
        messageText = `👎 <strong>${escapeHtml(n.sender)}</strong> wasn't a fan of your script <strong>"${escapeHtml(n.scriptTitle)}"</strong>.`;
      } else if (n.type === 'comment') {
        messageText = `💬 <strong>${escapeHtml(n.sender)}</strong> left a new comment on <strong>"${escapeHtml(n.scriptTitle)}"</strong>. Check it out!`;
      } else if (n.type === 'reply') {
        messageText = `↩️ <strong>${escapeHtml(n.sender)}</strong> replied to you: <em>"${escapeHtml(n.commentContent)}"</em>`;
      } else if (n.type === 'script_deleted') {
        messageText = `🗑️ <strong>Alert:</strong> Your script <strong>"${escapeHtml(n.scriptTitle)}"</strong> was removed by <strong>${escapeHtml(n.sender)}</strong>. Reason: <em>${escapeHtml(n.reason)}</em>`;
      } else if (n.type === 'ban') {
        messageText = `⛔ <strong>Account Suspended:</strong> Action taken by <strong>${escapeHtml(n.sender)}</strong>. Reason: <em>${escapeHtml(n.reason)}</em>`;
      }

      const time = new Date(n.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      item.innerHTML = `
        <div>${messageText}</div>
        <span class="notif-item-time">${time}</span>
      `;

      item.addEventListener('click', () => {
        if (n.scriptId) {
          document.getElementById('notif-dropdown').classList.remove('show');
          this.navigate(`detail/${n.scriptId}`);
        }
      });

      listBody.appendChild(item);
    });
  }

  navigate(route) {
    const path = route.startsWith('/') ? route : `/${route}`;
    window.history.pushState({}, '', path);
    void this.handleRoute();
  }

  async handleRoute() {
    const path = window.location.pathname;
    const cleanPath = path.replace(/^\//, '') || 'home';
    const parts = cleanPath.split('/');
    let viewName = parts[0];
    
    // Handle nested hashes if they exist (though less likely with History API)
    if (viewName.includes('#')) {
      viewName = viewName.split('#')[0];
    }
    const params = parts[1];
    const config = db.getOwnerConfig();
    const user = db.getCurrentUser();
    const passwordRecovery = db.isPasswordRecovery?.() || false;
    const isStaff = user && ['Owner', 'Co-Owner', 'Developer', 'Staff', 'Head Admin', 'Trial Staff'].includes(user.rank);
    const canHideMaintenance = user && user.rank === 'Owner';
    const canDisableMaintenance = user && ['Owner', 'Co-Owner', 'Developer'].includes(user.rank);

    if (passwordRecovery && viewName !== 'reset-password') {
      this.navigate('reset-password');
      return;
    }

    if (config.featureFlags?.maintenanceMode && !this._maintenanceHidden) {
      this.renderMaintenanceScreen({ isStaff, canHideMaintenance, canDisableMaintenance, user });
      return;
    }

    if (user && db.isBanned(user.username)) {
      this.renderBannedScreen(user);
      return;
    }

    document.querySelectorAll('.nav-tab').forEach(tab => {
      const tabRoute = tab.getAttribute('data-route');
      if (tabRoute === viewName) {
        tab.classList.add('active');
      } else {
        tab.classList.remove('active');
      }
    });

    this.updateHeader();
    this.renderAnnouncement();

    switch (viewName) {
      case 'home':
        renderHome(this.appContainer, (r) => this.navigate(r));
        break;
      case 'upload':
        renderUpload(this.appContainer, (r) => this.navigate(r));
        break;
      case 'trending':
        renderTrending(this.appContainer, (r) => this.navigate(r));
        break;
      case 'rules':
        renderRules(this.appContainer, (r) => this.navigate(r));
        break;
      case 'executors':
        renderExecutors(this.appContainer, (r) => this.navigate(r));
        break;
      case 'beta':
        renderBeta(this.appContainer, (r) => this.navigate(r));
        break;
      case 'docs':
        renderDocs(this.appContainer, (r) => this.navigate(r));
        break;
      case 'profile':
        renderProfile(this.appContainer, (r) => this.navigate(r));
        break;
      case 'mod':
        renderMod(this.appContainer, (r) => this.navigate(r));
        break;
      case 'detail':
        renderDetail(this.appContainer, (r) => this.navigate(r), params);
        break;
      case 'edit':
        renderEdit(this.appContainer, (r) => this.navigate(r), params);
        break;
      case 'user':
        renderUserProfile(this.appContainer, (r) => this.navigate(r), params);
        break;
      case 'auth':
        renderAuth(this.appContainer, (r) => this.navigate(r));
        break;
      case 'reset-password':
        renderResetPassword(this.appContainer, (r) => this.navigate(r));
        break;
      default:
        this.navigate('home');
        break;
    }

    window.scrollTo(0, 0);
  }

  renderMaintenanceScreen({ isStaff, canHideMaintenance, canDisableMaintenance, user }) {
    this.appContainer.innerHTML = `
      <section class="maintenance-section animate-fade-in">
        <div class="maintenance-panel glass-panel">
          <h1>We'll be right back</h1>
          <p>ScriptHub is undergoing scheduled maintenance to improve your experience. We'll be back online shortly — thanks for your patience!</p>
          ${isStaff ? `
            <div class="maintenance-staff-actions">
              <p class="form-helper">Staff access active${user ? ` for ${user.username}` : ''}.</p>
              ${canHideMaintenance ? `<button id="maintenance-hide-btn" class="btn btn-secondary">Hide</button>` : ''}
              ${canDisableMaintenance ? `<button id="maintenance-off-btn" class="btn btn-primary">Turn off maintenance</button>` : ''}
            </div>
          ` : ''}
        </div>
      </section>
    `;

    if (canHideMaintenance) {
      this.appContainer.querySelector('#maintenance-hide-btn')?.addEventListener('click', () => {
        this._maintenanceHidden = true;
        void this.handleRoute();
      });
    }

    this.appContainer.querySelector('#maintenance-off-btn')?.addEventListener('click', async () => {
      const result = await db.setMaintenanceMode(false);
      if (result.error) {
        alert(`Could not save maintenance mode: ${result.error}`);
        return;
      }
      await db.logAction('Maintenance Mode', 'Turned maintenance mode off', user.username);
      this._maintenanceHidden = false;
      await db.refreshOwnerConfig();
      void this.handleRoute();
    });
  }

  renderBannedScreen(user) {
    const banInfo = db.getBanInfo(user.username);
    this.appContainer.innerHTML = `
      <section class="maintenance-section animate-fade-in" style="display: flex; align-items: center; justify-content: center; min-height: 70vh;">
        <div class="maintenance-panel glass-panel" style="text-align: center; max-width: 500px; padding: 40px;">
          <div style="color: var(--danger); margin-bottom: 20px;">
            <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>
          </div>
          <h1 style="font-size: 24px; margin-bottom: 16px; color: var(--text-primary);">Access Denied</h1>
          <p style="color: var(--text-secondary); margin-bottom: 24px; font-size: 16px;">
            You've been banned by one of our staff members.
          </p>
          <div style="background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.2); padding: 16px; border-radius: 8px; margin-bottom: 32px; text-align: left;">
            <p style="font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--danger); font-weight: 700; margin-bottom: 8px;">Ban Reason</p>
            <p style="color: var(--text-primary); font-size: 14px; line-height: 1.5;">${escapeHtml(banInfo?.reason || 'No reason provided')}</p>
          </div>
          <button id="banned-logout-btn" class="btn btn-primary" style="width: 200px; margin: 0 auto;">Logout</button>
        </div>
      </section>
    `;

    this.appContainer.querySelector('#banned-logout-btn').addEventListener('click', async () => {
      await db.logout();
      window.dispatchEvent(new Event('auth-change'));
      this.navigate('home');
    });
  }
}

window.addEventListener('DOMContentLoaded', async () => {
  const appEl = document.getElementById('app');
  appEl.innerHTML = '<div class="glass-panel" style="padding:40px;text-align:center;margin-top:40px;"><p>Connecting to shared database...</p></div>';

  console.log('[ScriptHub] Awaiting db.ready...');
  try {
    await db.ready;
    console.log('[ScriptHub] db.ready resolved. initError:', db.initError);
  } catch (err) {
    console.error('[ScriptHub] db.ready rejected with error:', err);
  }

  if (db.initError) {
    appEl.innerHTML = `
      <div class="glass-panel" style="padding:40px;margin-top:40px;">
        <h2 style="color:var(--danger);margin-bottom:12px;">Database Setup Required</h2>
        <p style="margin-bottom:16px;">Could not connect to Supabase: ${db.initError}</p>
        <p style="margin-bottom:12px;">Run the SQL migration in your Supabase Dashboard -> SQL Editor:</p>
        <code style="display:block;background:var(--bg-secondary);padding:12px;border-radius:8px;font-size:13px;">supabase/migrations/001_scripthub_schema.sql</code>
      </div>`;
    return;
  }

  try {
    console.log('[ScriptHub] Initializing App instance...');
    window.appInstance = new App();
    console.log('[ScriptHub] App instance initialized successfully!');
  } catch (err) {
    console.error('[ScriptHub] Failed to initialize App:', err);
    appEl.innerHTML = `
      <div class="glass-panel" style="padding:40px;margin-top:40px;color:var(--danger);">
        <h2>Application Initialization Error</h2>
        <p>${err.message || err}</p>
      </div>`;
  }
});
// Trigger deployment
