import { db } from '../data.js';
import { showConfirm, showPrompt } from '../utils/dialogs.js';
import { escapeHtml, safeUrl } from '../utils/sanitize.js';

export function renderMod(appContainer, navigate) {
  appContainer.innerHTML = '';

  const currentUser = db.getCurrentUser();

  if (!currentUser || currentUser.rank === 'User') {
    appContainer.innerHTML = `
      <div class="auth-required-box glass-panel text-center animate-fade-in">
        <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--danger)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom:15px;"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
        <h2>Access Denied</h2>
        <p>You do not have administrative privileges to access this panel.</p>
        <div class="auth-buttons" style="margin-top: 20px;">
          <button id="go-home" class="btn btn-primary">Return to Home</button>
        </div>
      </div>
    `;
    appContainer.querySelector('#go-home').addEventListener('click', () => {
      navigate('home');
    });
    return;
  }

  const modWrapper = document.createElement('div');
  modWrapper.className = 'mod-layout-wrapper animate-fade-in';

  const isTrialStaff = currentUser.rank === 'Trial Staff';
  const isStaffOrHigher = ['Staff', 'Head Admin', 'Developer', 'Co-Owner', 'Owner'].includes(currentUser.rank);
  const isStrictOwner = currentUser.rank === 'Owner';

  modWrapper.innerHTML = `
    <!-- Left Sidebar -->
    <div class="mod-sidebar">
      <div class="mod-sidebar-menu">
        <div class="mod-menu-item active" data-mod-tab="mod-dash">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9"></rect><rect x="14" y="3" width="7" height="5"></rect><rect x="14" y="12" width="7" height="9"></rect><rect x="3" y="16" width="7" height="5"></rect></svg>
          Home
        </div>
        <div class="mod-menu-item" data-mod-tab="mod-users">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
          Users
        </div>
        <div class="mod-menu-item" data-mod-tab="mod-comments">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
          Comments
        </div>
        <div class="mod-menu-item" data-mod-tab="mod-scripts">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
          Scripts
        </div>
        <div class="mod-menu-item" data-mod-tab="mod-reports">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
          Reports
        </div>
        <div class="mod-menu-item" data-mod-tab="mod-reinstatements">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>
          Reinstatements
        </div>

        <hr class="mod-divider" />

        <div class="mod-menu-item" data-mod-tab="mod-discord">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
          Discord Migrate <span class="mod-owner-badge">Owner</span>
        </div>
        <div class="mod-menu-item" data-mod-tab="mod-tools">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
          Moderation tools
        </div>
        <div class="mod-menu-item" data-mod-tab="mod-automod">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
          Automod <span class="mod-owner-badge">Owner</span>
        </div>
        <div class="mod-menu-item" data-mod-tab="mod-flags">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path><line x1="4" y1="22" x2="4" y2="15"></line></svg>
          Feature flags <span class="mod-owner-badge">Owner</span>
        </div>
        <div class="mod-menu-item" data-mod-tab="mod-maintenance">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
          Maintenance <span class="mod-owner-badge">Owner</span>
        </div>
        <div class="mod-menu-item" data-mod-tab="mod-announcement">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 0 1 15.3-5.3"></path><path d="M20 15a8 8 0 0 1-15.3 5.2"></path><circle cx="12" cy="12" r="1"></circle></svg>
          Site Announcement <span class="mod-dev-badge">Dev+</span>
        </div>
        <div class="mod-menu-item" data-mod-tab="mod-blacklists">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
          Blacklists <span class="mod-owner-badge">Owner</span>
        </div>

        <hr class="mod-divider" />

        <div class="mod-menu-item exit-btn" id="exit-mod-panel">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
          Exit
        </div>
      </div>
    </div>

    <!-- Right Content Frame -->
    <div class="mod-content-area" id="mod-content-pane">
      <!-- Dynamic content gets injected here -->
    </div>
  `;

  appContainer.appendChild(modWrapper);

  const contentPane = modWrapper.querySelector('#mod-content-pane');

  function renderDashboard() {
    const totalUsers = db.getUsers().length;
    const totalScripts = db.getScripts().length;
    const pendingReports = db.getReports().filter(r => r.status === 'Pending').length;

    contentPane.innerHTML = `
      <div class="mod-pane-header">
        <h1>Dashboard</h1>
        <p class="subtitle">Welcome to the administration workspace.</p>
      </div>

      <div class="mod-metrics-row">
        <div class="metric-card glass-panel">
          <h2>${totalUsers.toLocaleString()}</h2>
          <span>Users</span>
        </div>
        <div class="metric-card glass-panel">
          <h2>${totalScripts.toLocaleString()}</h2>
          <span>Scripts</span>
        </div>
        <div class="metric-card glass-panel font-warning">
          <h2>${pendingReports.toLocaleString()}</h2>
          <span>Reports</span>
        </div>
      </div>

      <div class="audit-log-container glass-panel" style="margin-top: 30px;">
        <h3>Recent Audit Logs</h3>
        <div class="audit-log-list" id="audit-log-list-entries"></div>
      </div>
    `;

    const logList = contentPane.querySelector('#audit-log-list-entries');
    const logs = db.getAuditLogs();
    if (logs.length === 0) {
      logList.innerHTML = `<p class="no-data-msg">No administrative actions logged yet.</p>`;
    } else {
      logs.forEach(log => {
        const item = document.createElement('div');
        item.className = 'audit-log-row';
        item.innerHTML = `
          <span class="log-time">[${new Date(log.timestamp).toLocaleTimeString()}]</span>
          <span class="log-actor"><strong>${escapeHtml(log.actor)}</strong></span>
          <span class="log-action badge-dev">${escapeHtml(log.action)}</span>
          <span class="log-target">${escapeHtml(log.target)}</span>
        `;
        logList.appendChild(item);
      });
    }
  }

  function renderUsers(limit = 10, search = '') {
    if (!isStaffOrHigher) {
      contentPane.innerHTML = renderAccessDenied("Staff or Developer");
      return;
    }

    contentPane.innerHTML = `
      <div class="mod-pane-header">
        <h1>User Management</h1>
        <p>Promote, ban, or verify users. Owner controls are fully enabled.</p>
      </div>

      <div class="mod-search-bar glass-panel" style="margin-bottom: 20px; display: flex; gap: 10px;">
        <input type="text" id="user-search-input" class="form-input" placeholder="Search by username..." value="${escapeHtml(search)}" />
        <button id="user-search-btn" class="btn btn-primary">Search</button>
      </div>

      <div class="glass-panel">
        <table class="mod-data-table">
          <thead>
            <tr>
              <th>Username</th>
              <th>Join Date</th>
              <th>Rank</th>
              <th>Verified Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="user-table-body"></tbody>
        </table>
        <div id="user-pagination-container" style="padding: 20px; text-align: center;"></div>
      </div>
    `;

    const tbody = contentPane.querySelector('#user-table-body');
    const paginationContainer = contentPane.querySelector('#user-pagination-container');
    const searchInput = contentPane.querySelector('#user-search-input');
    const searchBtn = contentPane.querySelector('#user-search-btn');

    const performSearch = () => {
      const val = searchInput.value.trim();
      renderUsers(10, val);
    };

    searchBtn.addEventListener('click', performSearch);
    searchInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') performSearch(); });

    let users = db.getUsers();
    if (search) {
      users = users.filter(u => u.username.toLowerCase().includes(search.toLowerCase()));
    }

    const visibleUsers = users.slice(0, limit);
    visibleUsers.forEach(user => {
      const tr = document.createElement('tr');
      const isBanned = db.isBanned(user.username);
      
      tr.innerHTML = `
        <td>
          <div class="table-user-cell">
            <img class="mini-avatar" src="${safeUrl(user.avatarUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150')}" />
            <span class="presence-dot presence-${escapeHtml(user.status || 'offline')}" title="${escapeHtml(user.status || 'offline')}"></span>
            <strong class="user-row-profile-link" data-username="${user.username}">${escapeHtml(user.username)}</strong>
            ${isBanned ? '<span class="status-badge status-patched" style="margin-left:5px;">Banned</span>' : ''}
          </div>
        </td>
        <td>${escapeHtml(user.joinDate)}</td>
        <td>
          ${isStrictOwner && user.username !== currentUser.username ? `
            <select class="form-input select-input table-select" id="rank-select-${user.username}">
              <option value="User" ${user.rank === 'User' ? 'selected' : ''}>User</option>
              <option value="Trial Staff" ${user.rank === 'Trial Staff' ? 'selected' : ''}>Trial Staff</option>
              <option value="Staff" ${user.rank === 'Staff' ? 'selected' : ''}>Staff</option>
              <option value="Head Admin" ${user.rank === 'Head Admin' ? 'selected' : ''}>Head Admin</option>
              <option value="Developer" ${user.rank === 'Developer' ? 'selected' : ''}>Developer</option>
              <option value="Co-Owner" ${user.rank === 'Co-Owner' ? 'selected' : ''}>Co-Owner</option>
              <option value="Owner" ${user.rank === 'Owner' ? 'selected' : ''}>Owner</option>
            </select>
          ` : `<span class="badge-user">${escapeHtml(user.rank)}</span>`}
        </td>
        <td>
          ${user.verified ? '<span class="verified-check" style="color:var(--accent-color);">✓ Verified</span>' : 'Unverified'}
        </td>
        <td>
          <div class="table-actions-cell">
            ${user.username !== currentUser.username ? `
              <button class="btn btn-sm ${user.verified ? 'btn-secondary' : 'btn-primary'}" id="verify-btn-${user.username}">
                ${user.verified ? 'Unverify' : 'Verify'}
              </button>
              <button class="btn btn-sm ${isBanned ? 'btn-success' : 'btn-danger'}" id="ban-btn-${user.username}">
                ${isBanned ? 'Unban' : 'Ban'}
              </button>
              ${isStrictOwner ? `<button class="btn btn-sm btn-secondary" id="reset-pass-btn-${user.username}">Reset Password</button>` : ''}
            ` : '<em>Self</em>'}
          </div>
        </td>
      `;

      if (isStrictOwner && user.username !== currentUser.username) {
        const rankSelect = tr.querySelector(`#rank-select-${user.username}`);
        rankSelect.addEventListener('change', async (e) => {
          await db.updateUserRank(user.username, e.target.value, currentUser.username);
          alert(`Rank updated: ${user.username} is now ${e.target.value}.`);
          renderUsers(limit, search);
        });
      }

      tr.querySelector('.user-row-profile-link').addEventListener('click', () => {
        navigate(`user/${encodeURIComponent(user.username)}`);
      });

      if (user.username !== currentUser.username) {
        tr.querySelector(`#verify-btn-${user.username}`).addEventListener('click', async () => {
          const newStatus = await db.toggleUserVerification(user.username, currentUser.username);
          alert(`${user.username} has been ${newStatus ? 'verified' : 'unverified'} successfully.`);
          renderUsers(limit, search);
        });

        tr.querySelector(`#ban-btn-${user.username}`).addEventListener('click', async () => {
          if (isBanned) {
            if (await showConfirm('Unban User', `Unban ${user.username}?`, 'Unban')) {
              await db.unbanUser(user.username, currentUser.username);
              alert(`${user.username} has been unbanned and can access the platform again.`);
            }
          } else {
            const reason = await showPrompt('Ban User', `Enter a reason for banning ${user.username} (they will see this):`, { placeholder: 'Reason' });
            if (!reason || !reason.trim()) return;
            if (await showConfirm('Ban User', `Ban ${user.username}?`, 'Ban')) {
              await db.banUser(user.username, currentUser.username, reason.trim());
              alert(`${user.username} has been banned from the platform.`);
            }
          }
          renderUsers(limit, search);
        });

        tr.querySelector(`#reset-pass-btn-${user.username}`)?.addEventListener('click', async () => {
          const email = await showPrompt('Password Reset', `Enter ${user.username}'s email address to send a password reset:`, { placeholder: 'Email address' });
          if (!email || !email.trim()) return;
          const result = await db.sendPasswordReset(email.trim());
          if (result.error) {
            alert(result.error);
            return;
          }
          await db.logAction('Password Reset', `Sent password reset email for ${user.username}`, currentUser.username);
          alert('Password reset email sent to the user.');
        });
      }

      tbody.appendChild(tr);
    });

    if (users.length > limit) {
      const moreBtn = document.createElement('button');
      moreBtn.className = 'btn btn-secondary';
      moreBtn.innerText = 'View More';
      moreBtn.addEventListener('click', () => renderUsers(limit + 10, search));
      paginationContainer.appendChild(moreBtn);
    }
  }

  function renderComments(limit = 10, search = '') {
    if (!isStaffOrHigher) {
      contentPane.innerHTML = renderAccessDenied("Staff or Developer");
      return;
    }

    contentPane.innerHTML = `
      <div class="mod-pane-header">
        <h1>Comment Management</h1>
        <p>Review and remove comments violating community terms.</p>
      </div>

      <div class="mod-search-bar glass-panel" style="margin-bottom: 20px; display: flex; gap: 10px;">
        <input type="text" id="comment-search-input" class="form-input" placeholder="Search by username or content..." value="${escapeHtml(search)}" />
        <button id="comment-search-btn" class="btn btn-primary">Search</button>
      </div>

      <div class="glass-panel">
        <div id="comments-list-pane"></div>
        <div id="comments-pagination-container" style="padding: 20px; text-align: center;"></div>
      </div>
    `;

    const container = contentPane.querySelector('#comments-list-pane');
    const paginationContainer = contentPane.querySelector('#comments-pagination-container');
    const searchInput = contentPane.querySelector('#comment-search-input');
    const searchBtn = contentPane.querySelector('#comment-search-btn');

    const performSearch = () => {
      const val = searchInput.value.trim();
      renderComments(10, val);
    };

    searchBtn.addEventListener('click', performSearch);
    searchInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') performSearch(); });

    let comments = db.getComments();
    if (search) {
      const s = search.toLowerCase();
      comments = comments.filter(c => 
        c.username.toLowerCase().includes(s) || 
        c.content.toLowerCase().includes(s) ||
        (c.replies && c.replies.some(r => r.username.toLowerCase().includes(s) || r.content.toLowerCase().includes(s)))
      );
    }

    if (comments.length === 0) {
      container.innerHTML = `<p class="no-data-msg">No comments found.</p>`;
      return;
    }

    const visibleComments = comments.slice(0, limit);
    visibleComments.forEach(c => {
      const item = document.createElement('div');
      item.className = 'script-mini-row glass-panel';
      item.innerHTML = `
        <div class="row-info">
          <strong>${escapeHtml(c.username)}</strong> on script <em>${escapeHtml(c.scriptId)}</em>
          <p class="comment-preview-text">"${escapeHtml(c.content)}"</p>
        </div>
        <button class="btn btn-danger btn-sm" id="del-comm-${c.id}">Delete</button>
      `;
      item.querySelector(`#del-comm-${c.id}`).addEventListener('click', async () => {
        if (await showConfirm('Delete Comment', 'Delete this comment?', 'Delete')) {
          await db.deleteComment(c.id, currentUser.username);
          alert("Comment removed successfully.");
          renderComments(limit, search);
        }
      });
      container.appendChild(item);

      if (c.replies) {
        c.replies.forEach(r => {
          const replyItem = document.createElement('div');
          replyItem.className = 'script-mini-row glass-panel reply-offset';
          replyItem.innerHTML = `
            <div class="row-info">
              ↳ Reply by <strong>${escapeHtml(r.username)}</strong>:
              <p class="comment-preview-text">"${escapeHtml(r.content)}"</p>
            </div>
            <button class="btn btn-danger btn-sm" id="del-comm-${r.id}">Delete Reply</button>
          `;
          replyItem.querySelector(`#del-comm-${r.id}`).addEventListener('click', async () => {
            if (await showConfirm('Delete Reply', 'Delete this reply?', 'Delete')) {
              await db.deleteComment(r.id, currentUser.username);
              alert("Reply removed successfully.");
              renderComments(limit, search);
            }
          });
          container.appendChild(replyItem);
        });
      }
    });

    if (comments.length > limit) {
      const moreBtn = document.createElement('button');
      moreBtn.className = 'btn btn-secondary';
      moreBtn.innerText = 'View More';
      moreBtn.addEventListener('click', () => renderComments(limit + 10, search));
      paginationContainer.appendChild(moreBtn);
    }
  }

  function renderScripts(limit = 10, search = '') {
    contentPane.innerHTML = `
      <div class="mod-pane-header">
        <h1>Script Management</h1>
        <p>Review scripts. Trial Staff and higher have full permissions to delete inappropriate uploads.</p>
      </div>

      <div class="mod-search-bar glass-panel" style="margin-bottom: 20px; display: flex; gap: 10px;">
        <input type="text" id="script-search-input" class="form-input" placeholder="Search by title or uploader..." value="${escapeHtml(search)}" />
        <button id="script-search-btn" class="btn btn-primary">Search</button>
      </div>

      <div class="glass-panel">
        <div id="scripts-list-pane"></div>
        <div id="scripts-pagination-container" style="padding: 20px; text-align: center;"></div>
      </div>
    `;

    const container = contentPane.querySelector('#scripts-list-pane');
    const paginationContainer = contentPane.querySelector('#scripts-pagination-container');
    const searchInput = contentPane.querySelector('#script-search-input');
    const searchBtn = contentPane.querySelector('#script-search-btn');

    const performSearch = () => {
      const val = searchInput.value.trim();
      renderScripts(10, val);
    };

    searchBtn.addEventListener('click', performSearch);
    searchInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') performSearch(); });

    let scripts = db.getScripts();
    if (search) {
      const s = search.toLowerCase();
      scripts = scripts.filter(sc => 
        sc.title.toLowerCase().includes(s) || 
        sc.uploader.toLowerCase().includes(s)
      );
    }

    if (scripts.length === 0) {
      container.innerHTML = `<p class="no-data-msg">No scripts found.</p>`;
      return;
    }

    const visibleScripts = scripts.slice(0, limit);
    visibleScripts.forEach(s => {
      const item = document.createElement('div');
      item.className = 'script-mini-row glass-panel';
      item.innerHTML = `
        <div class="row-info">
          <h4>${escapeHtml(s.title)}</h4>
          <span>Uploaded by: <strong>${escapeHtml(s.uploader)}</strong> • Type: ${escapeHtml(s.type)} • Views: ${s.views}</span>
        </div>
        <button class="btn btn-danger btn-sm" id="del-script-${s.id}">Delete</button>
      `;
      item.querySelector(`#del-script-${s.id}`).addEventListener('click', async () => {
        const reason = await showPrompt('Delete Script', 'Enter a reason for deleting this script (will be sent to the uploader):', { placeholder: 'Reason' });
        if (!reason || !reason.trim()) return;
        if (await showConfirm('Delete Script', `Delete script "${s.title}" by ${s.uploader}?`, 'Delete')) {
          await db.deleteScript(s.id, currentUser.username, { reason: reason.trim(), notifyUploader: true });
          alert("Script removed from the platform.");
          renderScripts(limit, search);
        }
      });
      container.appendChild(item);
    });

    if (scripts.length > limit) {
      const moreBtn = document.createElement('button');
      moreBtn.className = 'btn btn-secondary';
      moreBtn.innerText = 'View More';
      moreBtn.addEventListener('click', () => renderScripts(limit + 10, search));
      paginationContainer.appendChild(moreBtn);
    }
  }

  function renderReports(limit = 10, search = '') {
    if (!isStaffOrHigher) {
      contentPane.innerHTML = renderAccessDenied("Staff or Developer");
      return;
    }

    contentPane.innerHTML = `
      <div class="mod-pane-header">
        <h1>Report Queue</h1>
        <p>Review reports sent by users regarding key system issues, duplicates, or malicious content.</p>
      </div>

      <div class="mod-search-bar glass-panel" style="margin-bottom: 20px; display: flex; gap: 10px;">
        <input type="text" id="report-search-input" class="form-input" placeholder="Search by title, reporter, or reason..." value="${escapeHtml(search)}" />
        <button id="report-search-btn" class="btn btn-primary">Search</button>
      </div>

      <div class="glass-panel">
        <div id="reports-list-pane"></div>
        <div id="reports-pagination-container" style="padding: 20px; text-align: center;"></div>
      </div>
    `;

    const container = contentPane.querySelector('#reports-list-pane');
    const paginationContainer = contentPane.querySelector('#reports-pagination-container');
    const searchInput = contentPane.querySelector('#report-search-input');
    const searchBtn = contentPane.querySelector('#report-search-btn');

    const performSearch = () => {
      const val = searchInput.value.trim();
      renderReports(10, val);
    };

    searchBtn.addEventListener('click', performSearch);
    searchInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') performSearch(); });

    let reports = db.getReports();
    if (search) {
      const s = search.toLowerCase();
      reports = reports.filter(r => 
        r.scriptTitle.toLowerCase().includes(s) || 
        r.reportedBy.toLowerCase().includes(s) ||
        r.reason.toLowerCase().includes(s)
      );
    }

    if (reports.length === 0) {
      container.innerHTML = `<p class="no-data-msg">No reports found.</p>`;
      return;
    }

    const visibleReports = reports.slice(0, limit);
    visibleReports.forEach(r => {
      const item = document.createElement('div');
      item.className = 'report-card-row glass-panel';
      item.innerHTML = `
        <div class="report-header">
          <strong>Report for: "${escapeHtml(r.scriptTitle)}"</strong>
          <span class="status-badge ${r.status === 'Pending' ? 'status-testing' : 'status-updated'}">${escapeHtml(r.status)}</span>
        </div>
        <div class="report-details" style="margin-top:10px;">
          <span>Reporter: <strong>${escapeHtml(r.reportedBy)}</strong> • Date: ${new Date(r.timestamp).toLocaleDateString()}</span>
          <p class="report-reason" style="margin-top:8px; color:var(--text-secondary);">Reason: "${escapeHtml(r.reason)}"</p>
        </div>
        ${r.status === 'Pending' ? `
          <div class="report-actions" style="margin-top:15px; display:flex; gap:10px;">
            <button class="btn btn-sm btn-danger" id="report-del-script-${r.id}">Delete Script</button>
            <button class="btn btn-sm btn-secondary" id="report-dismiss-${r.id}">Dismiss Report</button>
          </div>
        ` : ''}
      `;

      if (r.status === 'Pending') {
        item.querySelector(`#report-del-script-${r.id}`).addEventListener('click', async () => {
          const reason = await showPrompt('Delete Reported Script', 'Enter a reason for deleting this script (will be sent to the uploader):', { placeholder: 'Reason' });
          if (!reason || !reason.trim()) return;
          if (await showConfirm('Resolve Report', 'Delete the reported script and resolve the report?', 'Delete')) {
            await db.deleteScript(r.scriptId, currentUser.username, { reason: reason.trim(), notifyUploader: true });
            await db.resolveReport(r.id, "Resolved (Script Deleted)", currentUser.username);
            alert("Script removed from the platform.");
            renderReports(limit, search);
          }
        });

        item.querySelector(`#report-dismiss-${r.id}`).addEventListener('click', async () => {
          await db.resolveReport(r.id, "Dismissed", currentUser.username);
          alert("Report dismissed and removed from the queue.");
          renderReports(limit, search);
        });
      }

      container.appendChild(item);
    });

    if (reports.length > limit) {
      const moreBtn = document.createElement('button');
      moreBtn.className = 'btn btn-secondary';
      moreBtn.innerText = 'View More';
      moreBtn.addEventListener('click', () => renderReports(limit + 10, search));
      paginationContainer.appendChild(moreBtn);
    }
  }

  function renderReinstatements(limit = 10, search = '') {
    if (!isStaffOrHigher) {
      contentPane.innerHTML = renderAccessDenied("Staff or Developer");
      return;
    }

    contentPane.innerHTML = `
      <div class="mod-pane-header">
        <h1>Reinstatements</h1>
        <p>Review deleted scripts and restore them to the platform.</p>
      </div>

      <div class="mod-search-bar glass-panel" style="margin-bottom: 20px; display: flex; gap: 10px;">
        <input type="text" id="reinstatement-search-input" class="form-input" placeholder="Search by title or uploader..." value="${escapeHtml(search)}" />
        <button id="reinstatement-search-btn" class="btn btn-primary">Search</button>
      </div>

      <div class="glass-panel">
        <div id="deleted-scripts-pane"></div>
        <div id="reinstatements-pagination-container" style="padding: 20px; text-align: center;"></div>
      </div>
    `;

    const container = contentPane.querySelector('#deleted-scripts-pane');
    const paginationContainer = contentPane.querySelector('#reinstatements-pagination-container');
    const searchInput = contentPane.querySelector('#reinstatement-search-input');
    const searchBtn = contentPane.querySelector('#reinstatement-search-btn');

    const performSearch = () => {
      const val = searchInput.value.trim();
      renderReinstatements(10, val);
    };

    searchBtn.addEventListener('click', performSearch);
    searchInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') performSearch(); });

    let deleted = db.getDeletedScripts();
    if (search) {
      const s = search.toLowerCase();
      deleted = deleted.filter(sc => 
        sc.title.toLowerCase().includes(s) || 
        sc.uploader.toLowerCase().includes(s)
      );
    }

    if (deleted.length === 0) {
      container.innerHTML = `<p class="no-data-msg">No deleted scripts found.</p>`;
      return;
    }

    const visibleDeleted = deleted.slice(0, limit);
    visibleDeleted.forEach(s => {
      const item = document.createElement('div');
      item.className = 'script-mini-row glass-panel';
      item.innerHTML = `
        <div class="row-info">
          <h4>${escapeHtml(s.title)}</h4>
          <span>By <strong>${escapeHtml(s.uploader)}</strong> • Deleted by ${escapeHtml(s.deletedBy || 'Unknown')} • ${s.deletedAt ? new Date(s.deletedAt).toLocaleString() : ''}</span>
          ${s.deleteReason ? `<p class="comment-preview-text">Reason: "${escapeHtml(s.deleteReason)}"</p>` : ''}
        </div>
        <div class="table-actions-cell">
          <button class="btn btn-success btn-sm" id="reinstate-script-${s.id}">Reinstate</button>
        </div>
      `;
      item.querySelector(`#reinstate-script-${s.id}`).addEventListener('click', async () => {
        if (await showConfirm('Reinstate Script', `Restore script "${s.title}" by ${s.uploader}?`, 'Restore')) {
          await db.reinstateScript(s.id, currentUser.username);
          alert('Script has been reinstated and is now live on the platform.');
          renderReinstatements(limit, search);
        }
      });
      container.appendChild(item);
    });

    if (deleted.length > limit) {
      const moreBtn = document.createElement('button');
      moreBtn.className = 'btn btn-secondary';
      moreBtn.innerText = 'View More';
      moreBtn.addEventListener('click', () => renderReinstatements(limit + 10, search));
      paginationContainer.appendChild(moreBtn);
    }
  }

  function renderDiscord() {
    if (!isStrictOwner) {
      contentPane.innerHTML = renderAccessDenied("Owner");
      return;
    }

    const config = db.getOwnerConfig();

    contentPane.innerHTML = `
      <div class="mod-pane-header">
        <h1>Discord Migrate <span class="mod-owner-badge">Owner</span></h1>
        <p>Sync forum ranks and server members automatically via Discord guilds.</p>
      </div>

      <div class="glass-panel">
        <form id="discord-sync-form">
          <div class="form-group">
            <label for="discord-guild-id">Discord Guild ID</label>
            <input type="text" id="discord-guild-id" class="form-input" value="${config.discordMigrate.guildId}" placeholder="e.g. 123456789" required />
          </div>

          <h3>Guild Role Mapping</h3>
          <div class="form-row">
            <div class="form-group col-md-6">
              <label>Trial Staff Role ID</label>
              <input type="text" id="role-trial-staff" class="form-input" value="${config.discordMigrate.roleMapping['Trial Staff']}" />
            </div>
            <div class="form-group col-md-6">
              <label>Staff Role ID</label>
              <input type="text" id="role-staff" class="form-input" value="${config.discordMigrate.roleMapping['Staff']}" />
            </div>
          </div>
          <div class="form-row">
            <div class="form-group col-md-6">
              <label>Head Admin Role ID</label>
              <input type="text" id="role-head-admin" class="form-input" value="${config.discordMigrate.roleMapping['Head Admin']}" />
            </div>
            <div class="form-group col-md-6">
              <label>Developer Role ID</label>
              <input type="text" id="role-dev" class="form-input" value="${config.discordMigrate.roleMapping['Developer']}" />
            </div>
          </div>

          <div class="form-group">
            <label>API Connection Status</label>
            <div style="color: var(--success); font-weight: bold; margin-top:5px;">🟢 Synchronized and Listening</div>
          </div>

          <button type="submit" class="btn btn-primary">Save sync configurations</button>
        </form>
      </div>
    `;

    const form = contentPane.querySelector('#discord-sync-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      config.discordMigrate.guildId = contentPane.querySelector('#discord-guild-id').value;
      config.discordMigrate.roleMapping['Trial Staff'] = contentPane.querySelector('#role-trial-staff').value;
      config.discordMigrate.roleMapping['Staff'] = contentPane.querySelector('#role-staff').value;
      config.discordMigrate.roleMapping['Head Admin'] = contentPane.querySelector('#role-head-admin').value;
      config.discordMigrate.roleMapping['Developer'] = contentPane.querySelector('#role-dev').value;
      
      await db.saveOwnerConfig(config);
      await db.logAction("Discord Sync Config", `Updated Discord Migration config`, currentUser.username);
      alert("Discord configuration saved successfully.");
    });
  }

  function renderTools() {
    contentPane.innerHTML = `
      <div class="mod-pane-header">
        <h1>Moderation Tools</h1>
        <p>Access basic forum operations and features toggle.</p>
      </div>

      <div class="glass-panel">
        <div class="form-group">
          <label>Global Mode Status</label>
          <p>You are logged in as <strong>${escapeHtml(currentUser.username)}</strong> with rank <strong>${escapeHtml(currentUser.rank)}</strong>.</p>
        </div>
        <hr class="docs-divider" />
        <button id="clear-all-reports-btn" class="btn btn-danger">Dismiss All Closed Reports</button>
        <button id="view-system-audit-logs" class="btn btn-secondary" style="margin-left: 10px;">Audit Log View</button>
      </div>
    `;

    contentPane.querySelector('#clear-all-reports-btn').addEventListener('click', async () => {
      if (await showConfirm('Clear Reports', 'Clear all resolved reports?', 'Clear')) {
        const reports = db.getReports().filter(r => r.status === 'Pending');
        await db.saveReports(reports);
        alert("Resolved reports have been cleared from the queue.");
        await db.logAction("Flush Queue", "Flushed resolved reports list", currentUser.username);
      }
    });

    contentPane.querySelector('#view-system-audit-logs').addEventListener('click', () => {
      const dashItem = modWrapper.querySelector('[data-mod-tab="mod-dash"]');
      dashItem.click();
    });
  }

  function renderAutomod() {
    if (!isStrictOwner) {
      contentPane.innerHTML = renderAccessDenied("Owner");
      return;
    }

    const config = db.getOwnerConfig();

    contentPane.innerHTML = `
      <div class="mod-pane-header">
        <h1>Automod Settings <span class="mod-owner-badge">Owner</span></h1>
        <p>Set filters and rules for botting, script spamming, and duplicate code blocks.</p>
      </div>

      <div class="glass-panel">
        <form id="automod-form">
          <div class="form-group">
            <label class="toggle-container">
              <input type="checkbox" id="automod-enabled" ${config.automod.enabled ? 'checked' : ''} />
              <span class="toggle-slider"></span>
              Enable Automod Filters
            </label>
          </div>

          <div class="form-group">
            <label class="toggle-container">
              <input type="checkbox" id="automod-spam" ${config.automod.autoFilterSpam ? 'checked' : ''} />
              <span class="toggle-slider"></span>
              Auto Filter Spam Uploads & Comments
            </label>
          </div>

          <div class="form-group">
            <label for="automod-rate-limit">Maximum Uploads Per User Per Day</label>
            <input type="number" id="automod-rate-limit" class="form-input" style="width: 150px;" value="${config.automod.maxScriptsPerDay || 5}" min="1" max="50" />
          </div>

          <button type="submit" class="btn btn-primary">Save Automod Rules</button>
        </form>
      </div>
    `;

    const form = contentPane.querySelector('#automod-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      config.automod.enabled = contentPane.querySelector('#automod-enabled').checked;
      config.automod.autoFilterSpam = contentPane.querySelector('#automod-spam').checked;
      config.automod.maxScriptsPerDay = parseInt(contentPane.querySelector('#automod-rate-limit').value) || 5;

      await db.saveOwnerConfig(config);
      await db.logAction("Automod Config", "Updated Automod parameters", currentUser.username);
      alert("Automod settings updated and applied.");
    });
  }

  function renderFlags() {
    if (!isStrictOwner) {
      contentPane.innerHTML = renderAccessDenied("Owner");
      return;
    }

    const config = db.getOwnerConfig();

    contentPane.innerHTML = `
      <div class="mod-pane-header">
        <h1>Feature Flags <span class="mod-owner-badge">Owner</span></h1>
        <p>Enable or disable major site modules globally. Perfect for maintenance.</p>
      </div>

      <div class="glass-panel">
        <form id="flags-form">
          <div class="form-group">
            <label class="toggle-container">
              <input type="checkbox" id="flag-direct-execute" ${config.featureFlags.directExecute ? 'checked' : ''} />
              <span class="toggle-slider"></span>
              Allow Direct Execution Link
            </label>
          </div>

          <div class="form-group">
            <label class="toggle-container">
              <input type="checkbox" id="flag-signups" ${config.featureFlags.userSignups ? 'checked' : ''} />
              <span class="toggle-slider"></span>
              Enable User Registrations / Sign Up
            </label>
          </div>

          <div class="form-group">
            <label class="toggle-container">
              <input type="checkbox" id="flag-commenting" ${config.featureFlags.commenting ? 'checked' : ''} />
              <span class="toggle-slider"></span>
              Allow Public Commenting on Scripts
            </label>
          </div>

          <div class="form-group">
            <label class="toggle-container">
              <input type="checkbox" id="flag-uploading" ${config.featureFlags.scriptUploading ? 'checked' : ''} />
              <span class="toggle-slider"></span>
              Allow Script Uploading
            </label>
          </div>

          <div class="form-group">
            <label class="toggle-container">
              <input type="checkbox" id="flag-maintenance" ${config.featureFlags.maintenanceMode ? 'checked' : ''} />
              <span class="toggle-slider"></span>
              Enable Site Maintenance Lockdown
            </label>
          </div>

          <button type="submit" class="btn btn-primary">Save feature flags</button>
        </form>
      </div>
    `;

    const form = contentPane.querySelector('#flags-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nextMaintenance = contentPane.querySelector('#flag-maintenance').checked;
      config.featureFlags.directExecute = contentPane.querySelector('#flag-direct-execute').checked;
      config.featureFlags.userSignups = contentPane.querySelector('#flag-signups').checked;
      config.featureFlags.commenting = contentPane.querySelector('#flag-commenting').checked;
      config.featureFlags.scriptUploading = contentPane.querySelector('#flag-uploading').checked;
      config.featureFlags.maintenanceMode = nextMaintenance;

      const result = await db.setMaintenanceMode(nextMaintenance);
      if (result.error) {
        alert(`Could not save maintenance mode: ${result.error}`);
        return;
      }

      await db.saveOwnerConfig(config);
      await db.logAction("Feature Flags Toggle", "Modified feature modules toggles", currentUser.username);
      alert("Feature flags updated successfully.");
    });
  }

  function renderMaintenance() {
    if (!isStrictOwner) {
      contentPane.innerHTML = renderAccessDenied("Owner");
      return;
    }

    const config = db.getOwnerConfig();
    const enabled = !!config.featureFlags.maintenanceMode;

    contentPane.innerHTML = `
      <div class="mod-pane-header">
        <h1>Maintenance Lockdown <span class="mod-owner-badge">Owner</span></h1>
        <p>Disable the public website while staff continue working.</p>
      </div>
      <div class="glass-panel">
        <p style="margin-bottom:16px;">Current status: <strong>${enabled ? 'Maintenance enabled' : 'Website live'}</strong></p>
        <button id="maintenance-toggle-btn" class="btn ${enabled ? 'btn-success' : 'btn-danger'}">
          ${enabled ? 'Turn off maintenance' : 'Turn on maintenance'}
        </button>
      </div>
    `;

    contentPane.querySelector('#maintenance-toggle-btn').addEventListener('click', async () => {
      const nextState = !enabled;
      const result = await db.setMaintenanceMode(nextState);
      if (result.error) {
        alert(`Could not save maintenance mode: ${result.error}`);
        return;
      }
      await db.refreshOwnerConfig();
      await db.logAction('Maintenance Mode', `${nextState ? 'Enabled' : 'Disabled'} maintenance mode`, currentUser.username);
      alert(`Maintenance mode ${nextState ? 'enabled — the site is now locked down' : 'disabled — the site is back online'}.`);
      renderMaintenance();
    });
  }

  function renderAnnouncement() {
    const isDeveloperOrHigher = ['Developer', 'Co-Owner', 'Owner'].includes(currentUser.rank);
    if (!isDeveloperOrHigher) {
      contentPane.innerHTML = renderAccessDenied("Developer");
      return;
    }

    const config = db.getOwnerConfig();
    const announcement = config?.announcement || { enabled: false, message: '' };

    contentPane.innerHTML = `
      <div class="mod-pane-header">
        <h1>Site Announcement <span class="mod-dev-badge">Developer+</span></h1>
        <p>Broadcast a message to all users. The banner appears at the top of the page and can be dismissed per session.</p>
      </div>

      <div class="glass-panel">
        <form id="announcement-form">
          <div class="form-group">
            <label class="toggle-container">
              <input type="checkbox" id="announcement-enabled" ${announcement.enabled ? 'checked' : ''} />
              <span class="toggle-slider"></span>
              Enable Site-Wide Announcement
            </label>
          </div>

          <div class="form-group">
            <label for="announcement-message">Announcement Message</label>
            <textarea id="announcement-message" class="form-input" placeholder="Enter your announcement message here..." style="min-height: 100px; resize: vertical;">${escapeHtml(announcement.message || '')}</textarea>
            <p class="form-helper">Tip: Keep it concise and action-oriented. Users can dismiss it.</p>
          </div>

          <div class="form-group" style="display: flex; gap: 10px;">
            <button type="submit" class="btn btn-primary">Save Announcement</button>
            <button type="button" class="btn btn-secondary" id="preview-announcement-btn">Preview</button>
          </div>
        </form>
      </div>

      <div class="glass-panel" style="margin-top: 20px;">
        <h3>How It Works</h3>
        <ul style="margin-left: 20px; line-height: 1.8;">
          <li>When enabled, the announcement banner appears at the top of every page.</li>
          <li>Users can dismiss it by clicking "Okay!" — the dismissal persists for their session.</li>
          <li>On page refresh, the banner reappears (unless they dismiss it again).</li>
          <li>Disable the announcement to hide it from all users immediately.</li>
        </ul>
      </div>
    `;

    const form = contentPane.querySelector('#announcement-form');
    const previewBtn = contentPane.querySelector('#preview-announcement-btn');

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const enabled = contentPane.querySelector('#announcement-enabled').checked;
      const message = contentPane.querySelector('#announcement-message').value.trim();

      if (enabled && !message) {
        alert('Please enter an announcement message before enabling.');
        return;
      }

      config.announcement = { enabled, message };
      const result = await db.saveOwnerConfig(config);
      if (result.error) {
        alert(`Could not save announcement: ${result.error}`);
        return;
      }

      await db.logAction('Site Announcement', `${enabled ? 'Enabled' : 'Disabled'} site announcement`, currentUser.username);
      alert('Announcement saved successfully.');
      renderAnnouncement();
    });

    previewBtn.addEventListener('click', () => {
      const message = contentPane.querySelector('#announcement-message').value.trim();
      if (!message) {
        alert('Please enter a message to preview.');
        return;
      }
      alert(`Preview: ${message}`);
    });
  }

  function renderBlacklists() {
    if (!isStrictOwner) {
      contentPane.innerHTML = renderAccessDenied("Owner");
      return;
    }

    const config = db.getOwnerConfig();

    contentPane.innerHTML = `
      <div class="mod-pane-header">
        <h1>Blacklists <span class="mod-owner-badge">Owner</span></h1>
        <p>Add words or expressions to filter out from comments, titles, and descriptions.</p>
      </div>

      <div class="glass-panel">
        <h3>Word Blacklist</h3>
        <p>Any scripts uploaded containing these words will be rejected automatically.</p>
        <div class="form-group" style="display:flex; gap:10px;">
          <input type="text" id="blacklist-word-input" class="form-input" style="max-width:300px;" placeholder="Add banned word..." />
          <button class="btn btn-primary" id="add-blacklist-word">Add Word</button>
        </div>
        <div class="badge-list" id="blacklist-words-container" style="margin-top: 15px;"></div>
      </div>
    `;

    const container = contentPane.querySelector('#blacklist-words-container');
    const wordInput = contentPane.querySelector('#blacklist-word-input');

    function renderBannedWords() {
      container.innerHTML = '';
      const words = config.blacklists.words || [];
      if (words.length === 0) {
        container.innerHTML = '<em>No words blacklisted.</em>';
        return;
      }
      words.forEach(w => {
        const badge = document.createElement('span');
        badge.className = 'user-badge badge-trial-staff';
        badge.style.cursor = 'pointer';
        badge.style.marginRight = '8px';
        badge.style.display = 'inline-flex';
        badge.style.alignItems = 'center';
        badge.style.gap = '5px';
        badge.innerHTML = `${w} <strong style="color:var(--danger)">×</strong>`;
        
        badge.addEventListener('click', async () => {
          config.blacklists.words = config.blacklists.words.filter(item => item !== w);
          await db.saveOwnerConfig(config);
          await db.logAction("Remove Blacklist Word", `Removed word "${w}"`, currentUser.username);
          renderBannedWords();
        });
        container.appendChild(badge);
      });
    }

    contentPane.querySelector('#add-blacklist-word').addEventListener('click', async () => {
      const val = wordInput.value.trim().toLowerCase();
      if (val) {
        config.blacklists.words = config.blacklists.words || [];
        if (!config.blacklists.words.includes(val)) {
          config.blacklists.words.push(val);
          await db.saveOwnerConfig(config);
          await db.logAction("Add Blacklist Word", `Added word "${val}"`, currentUser.username);
          wordInput.value = '';
          renderBannedWords();
        }
      }
    });

    renderBannedWords();
  }

  function renderAccessDenied(requiredRank) {
    return `
      <div class="auth-required-box glass-panel text-center" style="margin-top:50px;">
        <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--danger)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom:15px;"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
        <h2>Access Restricted</h2>
        <p>This module requires <strong>${requiredRank}</strong> privileges.</p>
      </div>
    `;
  }

  // Handle Tab Switching
  modWrapper.querySelectorAll('[data-mod-tab]').forEach(tab => {
    tab.addEventListener('click', () => {
      modWrapper.querySelectorAll('[data-mod-tab]').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const target = tab.getAttribute('data-mod-tab');
      
      switch(target) {
        case 'mod-dash': renderDashboard(); break;
        case 'mod-users': renderUsers(); break;
        case 'mod-comments': renderComments(); break;
        case 'mod-scripts': renderScripts(); break;
        case 'mod-reports': renderReports(); break;
        case 'mod-reinstatements': renderReinstatements(); break;
        case 'mod-discord': renderDiscord(); break;
        case 'mod-tools': renderTools(); break;
        case 'mod-automod': renderAutomod(); break;
        case 'mod-flags': renderFlags(); break;
        case 'mod-maintenance': renderMaintenance(); break;
        case 'mod-announcement': renderAnnouncement(); break;
        case 'mod-blacklists': renderBlacklists(); break;
      }
    });
  });

  modWrapper.querySelector('#exit-mod-panel').addEventListener('click', () => {
    navigate('home');
  });

  // Initial render
  renderDashboard();
}
