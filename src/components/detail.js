import { db, fetchRobloxThumbnail, getDisplayScriptType, getScriptThumbnail, isSpecificGameScript, isStaffOrHigher, timeAgo } from '../data.js';
import { showConfirm, showPrompt } from '../utils/dialogs.js';
import { safeUrl } from '../utils/sanitize.js';

export function renderDetail(appContainer, navigate, params) {
  appContainer.innerHTML = '';
  const scriptId = params;

  const script = db.getScript(scriptId);
  if (!script) {
    appContainer.innerHTML = `
      <div class="auth-required-box glass-panel text-center animate-fade-in">
        <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--danger)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom:15px;"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
        <h2>Script Not Found</h2>
        <p>The script you are looking for does not exist or has been deleted by moderators.</p>
        <button id="go-home" class="btn btn-primary" style="margin-top:15px;">Back to Home</button>
      </div>
    `;
    appContainer.querySelector('#go-home').addEventListener('click', () => navigate('home'));
    return;
  }

  const currentUser = db.getCurrentUser();
  db.incrementViews(scriptId, currentUser?.username || null);
  const author = db.getUser(script.uploader);
  const isVerifiedAuthor = author ? author.verified : false;
  const thumbnail = getScriptThumbnail(script);
  const avatarUrl = author?.avatarUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150';

  // Update Metadata for SEO
  const seoTitle = `${escapeHtml(script.title)} - Roblox Script | ScriptHub`;
  const seoDesc = `Download the ${escapeHtml(script.title)} Roblox script. ${escapeHtml(script.description).substring(0, 150)}...`;
  document.title = seoTitle;
  document.querySelector('meta[name="description"]')?.setAttribute('content', seoDesc);
  document.querySelector('meta[property="og:title"]')?.setAttribute('content', seoTitle);
  document.querySelector('meta[property="og:description"]')?.setAttribute('content', seoDesc);

  // Add Schema.org SoftwareApplication structured data
  const existingSchema = document.getElementById('schema-script-detail');
  if (existingSchema) existingSchema.remove();
  const schemaScript = document.createElement('script');
  schemaScript.id = 'schema-script-detail';
  schemaScript.type = 'application/ld+json';
  schemaScript.text = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "name": script.title,
    "description": script.description,
    "applicationCategory": "GameApplication",
    "operatingSystem": "Windows, macOS, Android, iOS",
    "author": {
      "@type": "Person",
      "name": script.uploader
    },
    "aggregateRating": {
      "@type": "AggregateRating",
      "ratingValue": script.likes.length >= script.dislikes.length ? "4.5" : "3.0",
      "reviewCount": script.likes.length + script.dislikes.length + 1
    },
    "offers": {
      "@type": "Offer",
      "price": "0",
      "priceCurrency": "USD"
    }
  });
  document.head.appendChild(schemaScript);

  const isOwner = currentUser && script.uploader === currentUser.username;
  const isStaff = currentUser && isStaffOrHigher(currentUser.rank);
  const canEdit = isOwner || isStaff;
  const canDelete = isOwner || isStaff;

  const isLiked = currentUser ? (script.likes || []).includes(currentUser.username) : false;
  const isDisliked = currentUser ? (script.dislikes || []).includes(currentUser.username) : false;
  const isFavorited = currentUser ? (script.favorites || []).includes(currentUser.username) : false;

  const displayType = getDisplayScriptType(script);
  const gameSubtitle = isSpecificGameScript(script) && script.gameName
    ? script.gameName
    : displayType;

  const section = document.createElement('section');
  section.className = 'detail-section animate-fade-in';

  section.innerHTML = `
    <div class="script-hero glass-panel">
      <div class="script-hero-media">
        <div class="script-thumbnail-wrap" id="script-thumbnail-wrap">
          ${thumbnail ? `
            <img src="${safeUrl(thumbnail)}" alt="${escapeHtml(script.title)}" class="script-thumbnail-img" id="script-thumbnail-img" />
          ` : `
            <div class="script-thumbnail-placeholder" id="script-thumbnail-placeholder">
              <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>
            </div>
          `}
          <div class="script-thumbnail-views">${script.views.toLocaleString()} Views</div>
        </div>
        ${canEdit || canDelete ? `
          <div class="script-owner-actions">
            ${canEdit ? `<button id="edit-script-btn" class="btn btn-edit-script">Edit Script</button>` : ''}
            ${canDelete ? `<button id="delete-script-btn" class="btn btn-delete-script">Delete Script</button>` : ''}
          </div>
        ` : ''}
      </div>

      <div class="script-hero-info">
          <h1 class="script-hero-title">
          ${escapeHtml(script.title)}
          ${script.verifiedScript || isVerifiedAuthor ? `
            <span class="verified-badge-script">✓ Verified Script</span>
          ` : ''}
        </h1>
        <p class="script-hero-subtitle">${escapeHtml(gameSubtitle)}</p>

        <div class="script-uploader-row">
          <span class="uploader-label">Uploaded by</span>
          <a href="/user/${encodeURIComponent(script.uploader)}" class="uploader-profile-link" id="uploader-profile-link">
            <img src="${safeUrl(avatarUrl)}" alt="${escapeHtml(script.uploader)}" class="uploader-avatar" />
            <span class="uploader-name-link">${escapeHtml(script.uploader)}</span>
            ${isVerifiedAuthor ? `
              <span class="verified-check" title="Verified Creator">
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>
              </span>
            ` : ''}
          </a>
          <span class="script-upload-time">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
            ${timeAgo(script.timestamp || script.uploadDate || script.created_at)}
          </span>
        </div>

        <div class="script-primary-actions">
          ${script.robloxGameId ? `
            <a href="https://www.roblox.com/games/${encodeURIComponent(script.robloxGameId)}" target="_blank" rel="noopener" class="btn btn-game-link">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>
              Game Link
            </a>
          ` : ''}
          ${script.keySystem && script.keyLink ? `
            <a href="${safeUrl(script.keyLink)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">Get Key</a>
          ` : ''}
        </div>

        <div class="script-interaction-bar">
          <button id="like-btn" class="interaction-pill ${isLiked ? 'active-like' : ''}">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"></path></svg>
            <span id="likes-count">${(script.likes || []).length}</span>
          </button>
          <button id="dislike-btn" class="interaction-pill ${isDisliked ? 'active-dislike' : ''}">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3zm7-13h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17"></path></svg>
            <span id="dislikes-count">${(script.dislikes || []).length}</span>
          </button>
          <button id="favorite-btn" class="interaction-pill ${isFavorited ? 'active-favorite-pill' : ''}">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="${isFavorited ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
            Favorite
          </button>
          <button id="report-btn" class="interaction-pill interaction-pill-danger">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
            Report
          </button>
        </div>

        <div class="vote-bar-track">
          <div class="vote-bar-likes" id="vote-likes-bar" style="width: 50%;"></div>
        </div>
      </div>
    </div>

    <div class="script-content-grid">
      <div class="script-main-col">
        <div class="detail-desc-box glass-panel">
          <h2>Description</h2>
          <p class="description-text" id="description-text">${escapeHtml(script.description).replace(/\n/g, '<br>')}</p>
          <div class="desc-actions">
            <button id="show-changelog-btn" class="btn btn-secondary btn-sm">Show changelog</button>
          </div>
        </div>

        <div class="detail-code-box glass-panel">
          <div class="code-box-header">
            <h3>Script</h3>
            <div class="code-box-actions">
              <button id="btn-view-raw" class="btn btn-secondary btn-sm">View Raw</button>
              <button id="btn-copy-code" class="btn btn-primary btn-sm">Copy Script</button>
              <button id="btn-download-code" class="btn btn-success btn-sm">Download</button>
            </div>
          </div>
          <div class="code-wrapper">
            <pre><code id="lua-code-block">${escapeHtml(script.code)}</code></pre>
          </div>
          ${script.editedBy ? `<div class="code-edited-by">Edited by: <a href="/user/${encodeURIComponent(script.editedBy)}" class="profile-link">${escapeHtml(script.editedBy)}</a></div>` : ''}
        </div>

        <div class="detail-comments-box glass-panel">
          <h2>Comments <span class="comments-badge" id="comments-count">0</span></h2>
          <div class="comment-input-area">
            ${currentUser ? `
              <div class="comment-form">
                <img src="${safeUrl(currentUser.avatarUrl || avatarUrl)}" class="comment-input-avatar" alt="" />
                <div class="comment-input-wrap">
                  <textarea id="new-comment-text" class="form-input text-area" rows="2" placeholder="Comment your thoughts..."></textarea>
                  <button id="post-comment-btn" class="btn btn-primary btn-sm">Post</button>
                </div>
              </div>
            ` : `
              <p class="not-logged-in-msg"><a href="#" id="login-to-comment">Sign in</a> to join the conversation and leave a comment.</p>
            `}
          </div>
          <div class="comments-thread" id="comments-list"></div>
        </div>
      </div>

      <div class="script-side-col">
        <div class="properties-panel glass-panel">
          <h3>Properties</h3>
          <div class="property-row">
            <span class="prop-label">Key System</span>
            <span class="prop-val">${script.keySystem ? 'Required' : 'Keyless'}</span>
          </div>
          <div class="property-row">
            <span class="prop-label">Scope</span>
            <span class="prop-val">${displayType}</span>
          </div>
          ${isSpecificGameScript(script) ? `
            <div class="property-row">
              <span class="prop-label">Game</span>
              <span class="prop-val">${escapeHtml(script.gameName)}</span>
            </div>
          ` : ''}
          ${script.robloxGameId ? `
            <div class="property-row">
              <span class="prop-label">Roblox ID</span>
              <span class="prop-val">${escapeHtml(script.robloxGameId)}</span>
            </div>
          ` : ''}
        </div>

        <div class="properties-panel glass-panel">
          <h3>Supported Games</h3>
          <div class="games-tags-inline" id="games-tags-inline"></div>
          <button id="show-games-btn" class="btn btn-secondary btn-sm btn-block" style="margin-top:10px;">View all games</button>
        </div>
      </div>
    </div>

    <div id="changelog-modal" class="modal-overlay hidden">
      <div class="modal-content glass-panel">
        <div class="modal-header">
          <h2>Changelog — ${escapeHtml(script.title)}</h2>
          <button class="close-modal-btn">&times;</button>
        </div>
        <div class="modal-body">
          <pre>${escapeHtml(script.changelog || 'No changelog uploaded for this version.')}</pre>
        </div>
      </div>
    </div>

    <div id="games-modal" class="modal-overlay hidden">
      <div class="modal-content glass-panel">
        <div class="modal-header">
          <h2>Supported Games</h2>
          <button class="close-modal-btn">&times;</button>
        </div>
        <div class="modal-body games-modal-body">
          <div class="games-tags-list" id="games-list-container"></div>
        </div>
      </div>
    </div>

    <div id="raw-modal" class="modal-overlay hidden">
      <div class="modal-content glass-panel raw-modal-content">
        <div class="modal-header">
          <h2>Raw Lua Script</h2>
          <button class="close-modal-btn">&times;</button>
        </div>
        <div class="modal-body">
          <textarea readonly class="form-input code-area" rows="18" style="font-family: monospace;">${escapeHtml(script.code)}</textarea>
        </div>
      </div>
    </div>
  `;

  appContainer.appendChild(section);

  if (!thumbnail && script.robloxGameId && !script.thumbnailUrl) {
    const thumbWrap = section.querySelector('#script-thumbnail-wrap');
    fetchRobloxThumbnail(script.robloxGameId).then(url => {
      if (!url || !thumbWrap) return;
      db.cacheRobloxThumbnail(scriptId, url);
      const placeholder = thumbWrap.querySelector('#script-thumbnail-placeholder');
      const img = document.createElement('img');
      img.src = url;
      img.alt = escapeHtml(script.title);
      img.className = 'script-thumbnail-img';
      img.id = 'script-thumbnail-img';
      if (placeholder) {
        placeholder.replaceWith(img);
      } else {
        thumbWrap.prepend(img);
      }
    });
  }

  const gamesInline = section.querySelector('#games-tags-inline');
  const games = script.supportedGames || [];
  if (games.length === 0) {
    gamesInline.innerHTML = '<span class="no-data-msg">No games listed</span>';
  } else {
    games.slice(0, 5).forEach(game => {
      const tag = document.createElement('span');
      tag.className = 'game-support-tag';
      tag.innerText = game;
      gamesInline.appendChild(tag);
    });
    if (games.length > 5) {
      const more = document.createElement('span');
      more.className = 'game-support-tag';
      more.innerText = `+${games.length - 5} more`;
      gamesInline.appendChild(more);
    }
  }

  const likeBtn = section.querySelector('#like-btn');
  const dislikeBtn = section.querySelector('#dislike-btn');
  const favBtn = section.querySelector('#favorite-btn');
  const reportBtn = section.querySelector('#report-btn');
  const likesCount = section.querySelector('#likes-count');
  const dislikesCount = section.querySelector('#dislikes-count');
  const voteLikesBar = section.querySelector('#vote-likes-bar');

  function updateVoteDisplay() {
    const l = (script.likes || []).length;
    const d = (script.dislikes || []).length;
    likesCount.innerText = l;
    dislikesCount.innerText = d;
    const total = l + d;
    voteLikesBar.style.width = total === 0 ? '50%' : `${(l / total) * 100}%`;
  }

  if (currentUser) {
    likeBtn.addEventListener('click', async () => {
      const updated = await db.likeScript(scriptId, currentUser.username);
      if (updated && !updated.error) {
        script.likes = updated.likes;
        script.dislikes = updated.dislikes;
        likeBtn.classList.toggle('active-like', updated.likes.includes(currentUser.username));
        dislikeBtn.classList.remove('active-dislike');
        updateVoteDisplay();
      }
    });

    dislikeBtn.addEventListener('click', async () => {
      const updated = await db.dislikeScript(scriptId, currentUser.username);
      if (updated && !updated.error) {
        script.likes = updated.likes;
        script.dislikes = updated.dislikes;
        dislikeBtn.classList.toggle('active-dislike', updated.dislikes.includes(currentUser.username));
        likeBtn.classList.remove('active-like');
        updateVoteDisplay();
      }
    });

    favBtn.addEventListener('click', async () => {
      const updated = await db.favoriteScript(scriptId, currentUser.username);
      if (updated && !updated.error) {
        script.favorites = updated.favorites;
        favBtn.classList.toggle('active-favorite-pill', updated.favorites.includes(currentUser.username));
      }
    });

    reportBtn.addEventListener('click', async () => {
      const reason = await showPrompt('Report Script', 'Enter the reason for reporting this script:', { placeholder: 'Reason' });
      if (reason && reason.trim()) {
        await db.addReport(scriptId, script.title, currentUser.username, reason.trim());
        alert("Report submitted — our moderation team will review it shortly. Thank you!");
        await db.logAction("Report Script", `Reported script "${script.title}"`, currentUser.username);
      }
    });
  } else {
    const promptLogin = () => alert("Sign in to like, dislike, favourite, or report scripts.");
    likeBtn.addEventListener('click', promptLogin);
    dislikeBtn.addEventListener('click', promptLogin);
    favBtn.addEventListener('click', promptLogin);
    reportBtn.addEventListener('click', promptLogin);
  }

  const editBtn = section.querySelector('#edit-script-btn');
  if (editBtn) {
    editBtn.addEventListener('click', () => navigate(`edit/${scriptId}`));
  }

  const deleteBtn = section.querySelector('#delete-script-btn');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', async () => {
      if (isStaff && !isOwner) {
        const reason = await showPrompt('Delete Script', 'Enter a reason for deleting this script (will be sent to the uploader):', { placeholder: 'Reason' });
        if (!reason || !reason.trim()) return;
        if (await showConfirm('Delete Script', `Delete "${script.title}" by ${script.uploader}?`, 'Delete')) {
          await db.deleteScript(scriptId, currentUser.username, { reason: reason.trim(), notifyUploader: true });
          navigate('home');
        }
      } else {
        if (await showConfirm('Delete Your Script', `Delete your script "${script.title}"? This cannot be undone.`, 'Delete')) {
          await db.deleteScript(scriptId, currentUser.username);
          navigate('profile');
        }
      }
    });
  }

  section.querySelector('#uploader-profile-link')?.addEventListener('click', (e) => {
    e.preventDefault();
    navigate(`user/${encodeURIComponent(script.uploader)}`);
  });

  const copyBtn = section.querySelector('#btn-copy-code');
  copyBtn.addEventListener('click', () => {
    navigator.clipboard.writeText(script.code).then(() => {
      copyBtn.innerText = 'Copied!';
      setTimeout(() => { copyBtn.innerText = 'Copy Script'; }, 2000);
    });
  });

  section.querySelector('#btn-download-code').addEventListener('click', () => {
    const blob = new Blob([script.code], { type: 'text/plain' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${script.id}.lua`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  });

  const changelogModal = section.querySelector('#changelog-modal');
  const gamesModal = section.querySelector('#games-modal');
  const rawModal = section.querySelector('#raw-modal');

  section.querySelector('#show-changelog-btn').addEventListener('click', () => changelogModal.classList.remove('hidden'));
  section.querySelector('#show-games-btn').addEventListener('click', () => {
    const container = section.querySelector('#games-list-container');
    container.innerHTML = '';
    if (games.length === 0) {
      container.innerHTML = '<em>No supported games specified.</em>';
    } else {
      games.forEach(game => {
        const tag = document.createElement('span');
        tag.className = 'game-support-tag';
        tag.innerText = game;
        container.appendChild(tag);
      });
    }
    gamesModal.classList.remove('hidden');
  });
  section.querySelector('#btn-view-raw').addEventListener('click', () => rawModal.classList.remove('hidden'));

  section.querySelectorAll('.close-modal-btn').forEach(btn => {
    btn.addEventListener('click', (e) => e.target.closest('.modal-overlay').classList.add('hidden'));
  });

  const commentsList = section.querySelector('#comments-list');
  const commentsCountSpan = section.querySelector('#comments-count');

  function renderCommentsThread() {
    commentsList.innerHTML = '';
    const comments = db.getCommentsForScript(scriptId);
    commentsCountSpan.innerText = comments.length;

    if (comments.length === 0) {
      commentsList.innerHTML = `<p class="no-data-msg">No comments yet — be the first to start the conversation!</p>`;
      return;
    }

    comments.forEach(c => {
      const cUser = db.getUser(c.username);
      const isVerified = cUser ? cUser.verified : false;
      const commentCard = document.createElement('div');
      commentCard.className = 'comment-card-wrapper';

      const isStaffOrScriptOwner = currentUser && (
        isStaffOrHigher(currentUser.rank) ||
        c.username === currentUser.username ||
        script.uploader === currentUser.username
      );

      commentCard.innerHTML = `
        <div class="comment-main glass-panel">
          <div class="comment-avatar">
            <img src="${safeUrl(cUser ? cUser.avatarUrl : avatarUrl)}" alt="" />
          </div>
          <div class="comment-content-area">
            <div class="comment-header-row">
              <a href="/user/${encodeURIComponent(c.username)}" class="comment-username-link">${escapeHtml(c.username)}</a>
              ${isVerified ? `<span class="verified-check" title="Verified Creator"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg></span>` : ''}
              <span class="comment-time">${timeAgo(c.timestamp)}</span>
            </div>
            <p class="comment-text">${escapeHtml(c.content)}</p>
            <div class="comment-actions-row">
              ${currentUser ? `<button class="btn btn-link btn-xs" id="reply-btn-${c.id}">Reply</button>` : ''}
              ${isStaffOrScriptOwner ? `<button class="btn btn-link-danger btn-xs" id="del-btn-${c.id}">Delete</button>` : ''}
            </div>
          </div>
        </div>
        <div class="comment-replies" id="replies-container-${c.id}"></div>
      `;

      commentCard.querySelector('.comment-username-link')?.addEventListener('click', (e) => {
        e.preventDefault();
        navigate(`user/${encodeURIComponent(c.username)}`);
      });

      if (currentUser) {
        commentCard.querySelector(`#reply-btn-${c.id}`)?.addEventListener('click', async () => {
          const replyText = await showPrompt('Reply', `Reply to @${c.username}:`, { placeholder: 'Write a reply' });
          if (replyText && replyText.trim()) {
            const result = await db.addReply(scriptId, c.id, currentUser.username, replyText.trim());
            if (result.error) {
              const errorMsg = typeof result.error === 'object' ? (result.error.message || JSON.stringify(result.error)) : String(result.error);
              alert('Could not post your reply: ' + errorMsg);
            } else {
              renderCommentsThread();
            }
          }
        });
      }

      if (isStaffOrScriptOwner) {
        commentCard.querySelector(`#del-btn-${c.id}`)?.addEventListener('click', async () => {
          if (await showConfirm('Delete Comment', 'Delete this comment?', 'Delete')) {
            const result = await db.deleteComment(c.id, currentUser.username);
            if (!result || result.error) {
              alert('Unable to delete this comment. You may not have permission.');
            } else {
              renderCommentsThread();
            }
          }
        });
      }

      const repliesContainer = commentCard.querySelector(`#replies-container-${c.id}`);
      if (c.replies) {
        c.replies.forEach(r => {
          const rUser = db.getUser(r.username);
          const rIsVerified = rUser ? rUser.verified : false;
          const replyCard = document.createElement('div');
          replyCard.className = 'comment-reply-main glass-panel';

          const isStaffOrReplyOwner = currentUser && (
            isStaffOrHigher(currentUser.rank) ||
            r.username === currentUser.username ||
            script.uploader === currentUser.username
          );

          replyCard.innerHTML = `
            <div class="comment-avatar">
            <img src="${safeUrl(rUser ? rUser.avatarUrl : avatarUrl)}" alt="" />
            </div>
            <div class="comment-content-area">
              <div class="comment-header-row">
                <a href="/user/${encodeURIComponent(r.username)}" class="comment-username-link">${escapeHtml(r.username)}</a>
                ${rIsVerified ? `<span class="verified-check"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg></span>` : ''}
                <span class="comment-time">${timeAgo(r.timestamp)}</span>
              </div>
              <p class="comment-text">${escapeHtml(r.content)}</p>
              <div class="comment-actions-row">
                ${isStaffOrReplyOwner ? `<button class="btn btn-link-danger btn-xs" id="del-reply-btn-${r.id}">Delete</button>` : ''}
              </div>
            </div>
          `;

          replyCard.querySelector('.comment-username-link')?.addEventListener('click', (e) => {
            e.preventDefault();
            navigate(`user/${encodeURIComponent(r.username)}`);
          });

          if (isStaffOrReplyOwner) {
            replyCard.querySelector(`#del-reply-btn-${r.id}`)?.addEventListener('click', async () => {
              if (await showConfirm('Delete Reply', 'Delete this reply?', 'Delete')) {
                const result = await db.deleteComment(r.id, currentUser.username);
                if (!result || result.error) {
                  alert('Unable to delete this reply. You may not have permission.');
                } else {
                  renderCommentsThread();
                }
              }
            });
          }

          repliesContainer.appendChild(replyCard);
        });
      }

      commentsList.appendChild(commentCard);
    });
  }

  renderCommentsThread();

  const postCommentBtn = section.querySelector('#post-comment-btn');
  const newCommentText = section.querySelector('#new-comment-text');

  if (postCommentBtn) {
    postCommentBtn.addEventListener('click', async () => {
      const val = newCommentText.value.trim();
      if (!val) return;

      const config = db.getOwnerConfig();
      if (!config.featureFlags.commenting) {
        alert("Comments are currently disabled on this platform.");
        return;
      }

      const words = config.blacklists.words || [];
      for (let word of words) {
        if (val.toLowerCase().includes(word)) {
          alert("Your comment contains restricted words. Please revise it and try again.");
          return;
        }
      }

      postCommentBtn.disabled = true;
      const result = await db.addComment(scriptId, currentUser.username, val);
      postCommentBtn.disabled = false;
      
      if (result.error) {
        const errorMsg = typeof result.error === 'object' ? (result.error.message || JSON.stringify(result.error)) : String(result.error);
        alert('Could not post your comment: ' + errorMsg);
      } else {
        newCommentText.value = '';
        renderCommentsThread();
      }
    });
  }

  const loginToComment = section.querySelector('#login-to-comment');
  if (loginToComment) {
    loginToComment.addEventListener('click', (e) => {
      e.preventDefault();
      navigate('auth');
    });
  }
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
