import { db } from '../data.js';
import { showConfirm, showPrompt } from '../utils/dialogs.js';
import { escapeHtml, safeUrl } from '../utils/sanitize.js';

export function renderProfile(appContainer, navigate) {
  appContainer.innerHTML = '';

  const currentUser = db.getCurrentUser();
  const currentEmail = db.getAuthEmail();

  if (!currentUser) {
    appContainer.innerHTML = `
      <div class="auth-required-box glass-panel text-center animate-fade-in">
        <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--danger)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom:15px;"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
        <h2>Authentication Required</h2>
        <p>You must be signed in to view your profile settings.</p>
        <div class="auth-buttons" style="margin-top: 20px;">
          <button id="go-to-login" class="btn btn-primary">Sign In / Sign Up</button>
        </div>
      </div>
    `;
    appContainer.querySelector('#go-to-login').addEventListener('click', () => {
      navigate('auth');
    });
    return;
  }

  const section = document.createElement('section');
  section.className = 'profile-section animate-fade-in';

  section.innerHTML = `
    <div class="profile-layout">
      <!-- Sidebar user summary -->
      <div class="profile-sidebar glass-panel">
        <div class="profile-avatar-wrapper">
          <img src="${safeUrl(currentUser.avatarUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150')}" id="profile-display-avatar" alt="${escapeHtml(currentUser.username)} Roblox Script Developer Avatar" />
        </div>
        <h2 class="profile-display-name">${escapeHtml(currentUser.username)} ${currentUser.verified ? `
          <span class="verified-check" title="Verified Creator" style="color: var(--accent-color);">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" style="vertical-align: middle; fill: var(--accent-color);"><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>
          </span>
        ` : ''}</h2>
        <span class="user-badge badge-owner" id="profile-display-rank" style="margin-bottom:15px;">${escapeHtml(currentUser.rank)}</span>
        
        <div class="profile-stats-mini">
          <div><strong>${(currentUser.followers || []).length}</strong> followers</div>
          <div><strong>${(currentUser.following || []).length}</strong> following</div>
        </div>

        <div class="discord-sync-section">
          ${currentUser.discordLinked ? `
            <div class="discord-badge-linked">
              Linked: <strong>${escapeHtml(currentUser.discordUsername)}</strong>
            </div>
            <button id="disconnect-discord" class="btn btn-danger btn-sm btn-block">Disconnect Discord</button>
          ` : `
            <button id="connect-discord" class="btn btn-discord btn-sm btn-block">Connect Discord Account</button>
          `}
        </div>

        <div class="profile-meta-info">
          <div>Join date: ${escapeHtml(currentUser.joinDate || '6/12/2026')}</div>
        </div>

        <button id="view-public-profile" class="btn btn-secondary btn-sm btn-block" style="margin-top: 15px;">View public profile</button>
      </div>

      <!-- Main Config tabs -->
      <div class="profile-main glass-panel">
        <div class="profile-tab-header">
          <button class="profile-tab-btn active" data-tab="tab-info">Profile Info</button>
          <button class="profile-tab-btn" data-tab="tab-actions">Actions</button>
          <button class="profile-tab-btn" data-tab="tab-appearance">Appearance</button>
          <button class="profile-tab-btn" data-tab="tab-scripts">Scripts</button>
          <button class="profile-tab-btn" data-tab="tab-favorites">Favorites</button>
        </div>

        <div class="profile-tab-body">
          <!-- Profile Info Tab -->
          <div id="tab-info" class="profile-tab-content active-content">
            <form id="profile-info-form">
              <div class="form-group">
                <label for="profile-username">Username <small id="username-char-count">(0/20)</small></label>
                <input type="text" id="profile-username" class="form-input" value="${escapeHtml(currentUser.username)}" maxlength="20" required />
                <div id="username-cooldown-notice" class="form-helper-warning"></div>
                <small class="form-helper">Note: You can change your username once every 7 days!</small>
              </div>

              <div class="form-group">
                <label for="profile-bio">Developer Bio <small id="bio-char-count">(0/120)</small></label>
                <textarea id="profile-bio" class="form-input text-area" maxlength="120" rows="3" placeholder="Tell the Roblox scripting community about yourself and your Lua scripts...">${escapeHtml(currentUser.bio || '')}</textarea>
              </div>

              <div class="form-group">
                <label for="profile-avatar-url">Profile Picture URL</label>
                <input type="text" id="profile-avatar-url" class="form-input" value="${escapeHtml(currentUser.avatarUrl || '')}" placeholder="Image or GIF link..." />
                <small class="form-helper">GIF avatars are reserved for verified creators and staff.</small>
              </div>

              <div class="form-error" id="info-form-error"></div>
              <div class="form-success" id="info-form-success"></div>

              <button type="submit" class="btn btn-primary">Update profile</button>
            </form>
          </div>

          <!-- Actions Tab -->
          <div id="tab-actions" class="profile-tab-content">
            <form id="profile-actions-form">
              <h3>Change Email</h3>
              <div class="form-group">
                <label for="profile-email">Email Address</label>
                <input type="email" id="profile-email" class="form-input" value="${escapeHtml(currentEmail || '')}" required />
                <small class="form-helper">This is the private account email used for login and verification.</small>
              </div>
              <hr class="docs-divider" />
              <h3>Change Password</h3>
              <div class="form-group">
                <label for="profile-old-pass">Current Password</label>
                <input type="password" id="profile-old-pass" class="form-input" placeholder="••••••••" />
              </div>
              <div class="form-group">
                <label for="profile-new-pass">New Password</label>
                <input type="password" id="profile-new-pass" class="form-input" placeholder="••••••••" />
              </div>

              <div class="form-error" id="actions-form-error"></div>
              <div class="form-success" id="actions-form-success"></div>

              <button type="submit" class="btn btn-primary">Save changes</button>
            </form>
          </div>

          <!-- Appearance Tab -->
          <div id="tab-appearance" class="profile-tab-content">
            <h3>Appearance Settings</h3>
            <p>Customize the visual layout of ScriptHub to fit your aesthetic preference.</p>
            <div class="form-group" style="margin-top: 15px;">
              <label>Theme Mode</label>
              <div class="theme-option-row">
                <button id="btn-theme-dark" class="btn btn-secondary">🌙 Dark Theme (Recommended)</button>
                <button id="btn-theme-light" class="btn btn-secondary">☀️ Light Theme</button>
              </div>
            </div>
          </div>

          <!-- Scripts Tab -->
          <div id="tab-scripts" class="profile-tab-content">
            <h3>My Uploaded Scripts</h3>
            <div class="scripts-mini-list" id="profile-scripts-list"></div>
          </div>

          <!-- Favorites Tab -->
          <div id="tab-favorites" class="profile-tab-content">
            <h3>My Favorites</h3>
            <div class="scripts-mini-list" id="profile-favorites-list"></div>
          </div>
        </div>
      </div>
    </div>
  `;

  appContainer.appendChild(section);

  const usernameInput = section.querySelector('#profile-username');
  const usernameCharCount = section.querySelector('#username-char-count');
  const bioInput = section.querySelector('#profile-bio');
  const bioCharCount = section.querySelector('#bio-char-count');

  function updateCharCounts() {
    usernameCharCount.innerText = `(${usernameInput.value.length}/20)`;
    bioCharCount.innerText = `(${bioInput.value.length}/120)`;
  }
  usernameInput.addEventListener('input', updateCharCounts);
  bioInput.addEventListener('input', updateCharCounts);
  updateCharCounts();

  const cooldownNotice = section.querySelector('#username-cooldown-notice');
  const isUsernameEditable = checkUsernameCooldown();

  function checkUsernameCooldown() {
    if (!currentUser.lastUsernameChange) return true;
    const lastChange = new Date(currentUser.lastUsernameChange).getTime();
    const msDiff = Date.now() - lastChange;
    const daysDiff = msDiff / (1000 * 60 * 60 * 24);

    if (daysDiff < 7) {
      const remainingDays = Math.ceil(7 - daysDiff);
      const lastFormatted = new Date(lastChange).toLocaleDateString();
      cooldownNotice.innerText = `Username updated on ${lastFormatted}. Locked for ${remainingDays} more day(s).`;
      usernameInput.disabled = true;
      return false;
    }
    return true;
  }

  const connectDiscordBtn = section.querySelector('#connect-discord');
  const disconnectDiscordBtn = section.querySelector('#disconnect-discord');

  if (connectDiscordBtn) {
    connectDiscordBtn.addEventListener('click', async () => {
      const discTag = await showPrompt('Link Discord', 'Enter your Discord Tag:', { placeholder: 'Discord tag' });
      if (discTag) {
        const users = db.getUsers();
        const user = users.find(u => u.username === currentUser.username);
        user.discordLinked = true;
        user.discordUsername = discTag;
        const saveResult = await db.saveUsers(users);
        if (saveResult?.error) {
          alert(`Failed to link Discord: ${saveResult.error}`);
          return;
        }
        alert("Discord account linked successfully!");
        renderProfile(appContainer, navigate);
      }
    });
  }

  if (disconnectDiscordBtn) {
    disconnectDiscordBtn.addEventListener('click', async () => {
      if (await showConfirm('Disconnect Discord', 'Disconnect Discord from your profile?', 'Disconnect')) {
        const users = db.getUsers();
        const user = users.find(u => u.username === currentUser.username);
        user.discordLinked = false;
        user.discordUsername = '';
        const saveResult = await db.saveUsers(users);
        if (saveResult?.error) {
          alert(`Failed to disconnect Discord: ${saveResult.error}`);
          return;
        }
        alert("Discord account has been disconnected from your profile.");
        renderProfile(appContainer, navigate);
      }
    });
  }

  const infoForm = section.querySelector('#profile-info-form');
  const infoError = section.querySelector('#info-form-error');
  const infoSuccess = section.querySelector('#info-form-success');
  const avatarUrlInput = section.querySelector('#profile-avatar-url');

  infoForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    infoError.innerText = '';
    infoSuccess.innerText = '';

    const newUsername = usernameInput.value.trim();
    const newBio = bioInput.value.trim();
    const newAvatar = avatarUrlInput.value.trim();

    const users = db.getUsers();
    const user = users.find(u => u.username === currentUser.username);

    if (newAvatar.toLowerCase().endsWith('.gif') || newAvatar.includes('giphy.com') || newAvatar.includes('.gif?')) {
      const hasGifAccess = currentUser.rank !== 'User' || currentUser.verified;
      if (!hasGifAccess) {
        infoError.innerText = 'GIF avatar urls are restricted to verified creators and staff!';
        return;
      }
    }

    if (newUsername !== currentUser.username) {
      if (!isUsernameEditable) {
        infoError.innerText = 'Username edit is on cooldown.';
        return;
      }

      const usernameExists = users.some(u => u.username.toLowerCase() === newUsername.toLowerCase() && u.username !== currentUser.username);
      if (usernameExists) {
        infoError.innerText = 'Username is already taken.';
        return;
      }

      const oldUsername = user.username;
      
      const scripts = db.getScripts();
      scripts.forEach(s => {
        if (s.uploader === oldUsername) s.uploader = newUsername;
        s.likes = (s.likes || []).map(u => u === oldUsername ? newUsername : u);
        s.dislikes = (s.dislikes || []).map(u => u === oldUsername ? newUsername : u);
        s.favorites = (s.favorites || []).map(u => u === oldUsername ? newUsername : u);
      });
      await db.saveScripts(scripts);

      const comments = db.getComments();
      comments.forEach(c => {
        if (c.username === oldUsername) c.username = newUsername;
        c.likes = (c.likes || []).map(u => u === oldUsername ? newUsername : u);
        c.dislikes = (c.dislikes || []).map(u => u === oldUsername ? newUsername : u);
        if (c.replies) {
          c.replies.forEach(r => {
            if (r.username === oldUsername) r.username = newUsername;
            r.likes = (r.likes || []).map(u => u === oldUsername ? newUsername : u);
            r.dislikes = (r.dislikes || []).map(u => u === oldUsername ? newUsername : u);
          });
        }
      });
      await db.saveComments(comments);

      user.username = newUsername;
      user.lastUsernameChange = new Date().toISOString();
      db.setCurrentUser(newUsername);
    }

    user.bio = newBio;
    user.avatarUrl = newAvatar;
    const saveResult = await db.saveUsers(users);

    if (saveResult?.error) {
      infoError.innerText = `Failed to save profile: ${saveResult.error}`;
      return;
    }

    infoSuccess.innerText = 'Profile details updated.';
    await db.logAction("Profile Edit", `Updated profile data`, currentUser.username);

    setTimeout(() => {
      renderProfile(appContainer, navigate);
      window.dispatchEvent(new Event('auth-change'));
    }, 1000);
  });

  const actionsForm = section.querySelector('#profile-actions-form');
  const actionsError = section.querySelector('#actions-form-error');
  const actionsSuccess = section.querySelector('#actions-form-success');
  const emailInput = section.querySelector('#profile-email');
  const oldPassInput = section.querySelector('#profile-old-pass');
  const newPassInput = section.querySelector('#profile-new-pass');

  actionsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    actionsError.innerText = '';
    actionsSuccess.innerText = '';

    const newEmail = emailInput.value.trim();
    const oldPass = oldPassInput.value;
    const newPass = newPassInput.value;

    let changed = false;
    const updates = {};

    if (newEmail !== currentEmail) {
      updates.email = newEmail;
      changed = true;
    }

    if (oldPass || newPass) {
      if (!oldPass || !newPass) {
        actionsError.innerText = 'Enter both current and new password to change it.';
        return;
      }
      const { error } = await db.verifyCurrentPassword(oldPass);
      if (error) {
        actionsError.innerText = 'Current password verification failed.';
        return;
      }
      updates.newPassword = newPass;
      changed = true;
    }

    if (!changed) {
      actionsError.innerText = 'No parameters were changed.';
      return;
    }

    const result = await db.updateAccount(updates);
    if (result.error) {
      actionsError.innerText = result.error;
      return;
    }

    actionsSuccess.innerText = 'Account settings saved successfully.';
    oldPassInput.value = '';
    newPassInput.value = '';
  });

  const themeDark = section.querySelector('#btn-theme-dark');
  const themeLight = section.querySelector('#btn-theme-light');

  themeDark.addEventListener('click', () => {
    document.documentElement.setAttribute('data-theme', 'dark');
    localStorage.setItem('sb_theme', 'dark');
    alert("Dark Mode enabled. Easy on the eyes!");
  });

  themeLight.addEventListener('click', () => {
    document.documentElement.setAttribute('data-theme', 'light');
    localStorage.setItem('sb_theme', 'light');
    alert("Light Mode enabled. Bright and clear!");
  });

  const tabButtons = section.querySelectorAll('.profile-tab-btn');
  const tabContents = section.querySelectorAll('.profile-tab-content');

  tabButtons.forEach(btn => {
    btn.addEventListener('click', (e) => {
      const targetId = e.target.getAttribute('data-tab');

      tabButtons.forEach(b => b.classList.remove('active'));
      tabContents.forEach(c => c.classList.remove('active-content'));

      e.target.classList.add('active');
      section.querySelector('#' + targetId).classList.add('active-content');
    });
  });

  const scriptsList = section.querySelector('#profile-scripts-list');
  const myScripts = db.getScripts().filter(s => s.uploader === currentUser.username);
  if (myScripts.length === 0) {
    scriptsList.innerHTML = `<p class="no-data-msg">You have not uploaded any scripts yet.</p>`;
  } else {
    myScripts.forEach(s => {
      const row = document.createElement('div');
      row.className = 'script-mini-row glass-panel';
      row.innerHTML = `
        <div class="row-info">
          <h4>${escapeHtml(s.title)}</h4>
          <span>👁 ${s.views} views • 👍 ${s.likes.length} likes</span>
        </div>
        <div class="row-actions">
          <button class="btn btn-secondary btn-sm" id="view-script-${s.id}">View</button>
          <button class="btn btn-primary btn-sm" id="edit-script-${s.id}">Edit</button>
          <button class="btn btn-danger btn-sm" id="del-script-${s.id}">Delete</button>
        </div>
      `;
      row.querySelector(`#view-script-${s.id}`).addEventListener('click', () => navigate(`detail/${s.id}`));
      row.querySelector(`#edit-script-${s.id}`).addEventListener('click', () => navigate(`edit/${s.id}`));
      row.querySelector(`#del-script-${s.id}`).addEventListener('click', async () => {
        if (await showConfirm('Delete Script', `Delete script "${s.title}"?`, 'Delete')) {
          await db.deleteScript(s.id, currentUser.username);
          alert("Script deleted successfully.");
          renderProfile(appContainer, navigate);
        }
      });
      scriptsList.appendChild(row);
    });
  }

  const favoritesList = section.querySelector('#profile-favorites-list');
  const myFavs = db.getScripts().filter(s => (s.favorites || []).includes(currentUser.username));
  if (myFavs.length === 0) {
    favoritesList.innerHTML = `<p class="no-data-msg">You have not favorited any scripts yet.</p>`;
  } else {
    myFavs.forEach(s => {
      const row = document.createElement('div');
      row.className = 'script-mini-row glass-panel';
      row.innerHTML = `
        <div class="row-info">
          <h4>${escapeHtml(s.title)}</h4>
          <span>uploader: ${escapeHtml(s.uploader)}</span>
        </div>
        <button class="btn btn-secondary btn-sm" id="view-fav-${s.id}">View</button>
      `;
      row.querySelector(`#view-fav-${s.id}`).addEventListener('click', () => navigate(`detail/${s.id}`));
      favoritesList.appendChild(row);
    });
  }

  section.querySelector('#view-public-profile').addEventListener('click', () => {
    navigate(`user/${encodeURIComponent(currentUser.username)}`);
  });
}
