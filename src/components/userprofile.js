import { db, canBanUsers } from '../data.js';
import { createScriptCard } from '../utils/scriptCard.js';
import { showConfirm, showPrompt } from '../utils/dialogs.js';
import { escapeHtml, safeUrl } from '../utils/sanitize.js';

export function renderUserProfile(appContainer, navigate, username) {
  appContainer.innerHTML = '';

  const user = db.getUser(username);
  if (!user) {
    appContainer.innerHTML = `
      <div class="auth-required-box glass-panel text-center animate-fade-in">
        <h2>User Not Found</h2>
        <p>This user does not exist.</p>
        <button id="go-home" class="btn btn-primary" style="margin-top:15px;">Back to Home</button>
      </div>
    `;
    appContainer.querySelector('#go-home').addEventListener('click', () => navigate('home'));
    return;
  }

  const currentUser = db.getCurrentUser();
  const isOwnProfile = currentUser && currentUser.username === user.username;
  const canBan = currentUser && canBanUsers(currentUser.rank) && !isOwnProfile;
  const isBanned = db.isBanned(user.username);
  const userScripts = db.getScripts().filter(s => s.uploader === user.username);
  const isFollowing = currentUser && (user.followers || []).includes(currentUser.username);

  const section = document.createElement('section');
  section.className = 'public-profile-section animate-fade-in';

  section.innerHTML = `
    <div class="public-profile-hero glass-panel">
      <div class="public-profile-avatar-wrap">
        <img src="${safeUrl(user.avatarUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150')}" alt="${escapeHtml(user.username)}" class="public-profile-avatar" />
        <span class="presence-dot presence-${user.status || 'offline'}" title="${escapeHtml(user.status || 'offline')}"></span>
        ${user.verified ? `
          <span class="verified-badge-profile" title="Verified Creator">✓</span>
        ` : ''}
      </div>
      <div class="public-profile-info">
        <h1 class="public-profile-name">${escapeHtml(user.username)}</h1>
        <span class="user-badge badge-owner">${escapeHtml(user.rank)}</span>
        <p class="public-profile-bio">${escapeHtml(user.bio || 'No bio yet.')}</p>
        <div class="public-profile-stats">
          <div><strong>${(user.followers || []).length}</strong> followers</div>
          <div><strong>${(user.following || []).length}</strong> following</div>
          <div><strong>${userScripts.length}</strong> scripts</div>
        </div>
        <div class="public-profile-meta">Joined ${escapeHtml(user.joinDate || 'Unknown')}</div>
        <div class="public-profile-actions">
          ${isOwnProfile ? `
            <button id="edit-own-profile" class="btn btn-primary">Edit Profile</button>
          ` : currentUser ? `
            <button id="follow-user-btn" class="btn ${isFollowing ? 'btn-secondary' : 'btn-primary'}">${isFollowing ? 'Following' : 'Follow'}</button>
          ` : `
            <button id="sign-in-follow-btn" class="btn btn-primary">Follow</button>
          `}
          ${canBan ? `
            <button id="ban-user-btn" class="btn ${isBanned ? 'btn-success' : 'btn-danger'}">
              ${isBanned ? 'Unban User' : 'Ban User'}
            </button>
          ` : ''}
        </div>
      </div>
    </div>

    <div class="public-profile-scripts">
      <h2 class="page-title" style="font-size:20px;margin-bottom:16px;">Scripts by ${escapeHtml(user.username)}</h2>
      <div id="user-scripts-grid" class="scripts-grid"></div>
    </div>
  `;

  appContainer.appendChild(section);

  if (isOwnProfile) {
    section.querySelector('#edit-own-profile').addEventListener('click', () => navigate('profile'));
  }

  section.querySelector('#follow-user-btn')?.addEventListener('click', async () => {
    const result = await db.followUser(user.username);
    if (result.error) {
      alert(result.error);
      return;
    }
    renderUserProfile(appContainer, navigate, username);
  });

  section.querySelector('#sign-in-follow-btn')?.addEventListener('click', () => navigate('auth'));

  if (canBan) {
    section.querySelector('#ban-user-btn').addEventListener('click', async () => {
      if (isBanned) {
        if (await showConfirm('Unban User', `Lift ban for ${user.username}?`, 'Unban')) {
          await db.unbanUser(user.username, currentUser.username);
          alert(`Unbanned ${user.username}`);
          renderUserProfile(appContainer, navigate, username);
        }
      } else {
        const reason = await showPrompt('Ban User', `Enter a reason for banning ${user.username} (they will see this):`, { placeholder: 'Reason' });
        if (!reason || !reason.trim()) return;
        if (await showConfirm('Ban User', `Ban ${user.username}?`, 'Ban')) {
          await db.banUser(user.username, currentUser.username, reason.trim());
          alert(`Banned ${user.username}`);
          renderUserProfile(appContainer, navigate, username);
        }
      }
    });
  }

  const grid = section.querySelector('#user-scripts-grid');
  if (userScripts.length === 0) {
    grid.innerHTML = `<p class="no-data-msg glass-panel" style="padding:20px;grid-column:1/-1;">This user hasn't uploaded any scripts yet.</p>`;
  } else {
    userScripts.forEach(s => {
      grid.appendChild(createScriptCard(s, navigate, { showUploader: false }));
    });
  }
}
