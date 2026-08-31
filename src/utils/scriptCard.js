import { db, fetchRobloxThumbnail, getDisplayScriptType, getScriptThumbnail } from '../data.js';
import { escapeHtml, safeUrl } from './sanitize.js';

export function formatUploadDate(uploadDate) {
  if (!uploadDate) return 'Unknown';
  const parsed = new Date(uploadDate).getTime();
  if (Number.isNaN(parsed)) return 'Unknown';
  const diff = Math.max(0, Date.now() - parsed);
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  if (days > 7) {
    const weeks = Math.floor(days / 7);
    return `${weeks}w ago`;
  }
  if (days >= 1) return `${days}d ago`;
  const hours = Math.floor(diff / (1000 * 60 * 60));
  if (hours >= 1) return `${hours}h ago`;
  return 'Just now';
}

export function createScriptCard(script, navigate, options = {}) {
  const { showUploader = true } = options;
  const author = db.getUser(script.uploader);
  const isVerifiedAuthor = author ? author.verified : false;
  const thumb = getScriptThumbnail(script);
  const dateString = formatUploadDate(script.timestamp || script.uploadDate || script.created_at);

  let cardBg = 'var(--bg-card)';
  if (script.id === 'canhub-v2') {
    cardBg = 'linear-gradient(135deg, rgba(43,48,76,0.15) 0%, rgba(23,26,43,0.1) 100%)';
  }

  let headerStyle = `background: ${cardBg}; border: 1px solid var(--border-color); position: relative; overflow: hidden;`;

  const card = document.createElement('div');
  card.className = 'script-card glass-panel animate-fade-in';

  card.innerHTML = `
    <div class="script-card-header" style="${headerStyle}">
      ${thumb ? `
        <img src="${safeUrl(thumb)}" loading="lazy" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; object-fit: cover; z-index: 1;" />
        <div style="position: absolute; top: 0; left: 0; right: 0; bottom: 0; background: linear-gradient(180deg, transparent 50%, rgba(10, 10, 15, 0.85) 100%); z-index: 2;"></div>
      ` : `
        <svg class="script-card-cube" xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="z-index: 2;"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>
      `}
      ${script.verifiedScript || isVerifiedAuthor ? `
        <span class="verified-badge" title="Verified Content" style="z-index: 2;">
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
        </span>
      ` : ''}
      <div class="script-card-views" style="z-index: 2;">👁 ${(script.views || 0).toLocaleString()}</div>
    </div>
    <div class="script-card-body">
      <h3 class="script-card-title">${escapeHtml(script.title)}</h3>
      <div class="script-card-meta">
        ${showUploader ? `
          <div class="uploader-info">
            <span class="uploader-name uploader-name-clickable" data-uploader="${escapeHtml(script.uploader)}">${escapeHtml(script.uploader)}</span>
            ${isVerifiedAuthor ? `
              <span class="verified-check" title="Verified Creator" style="color: var(--accent-color);">
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style="vertical-align: middle; fill: var(--accent-color);"><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>
              </span>
            ` : ''}
          </div>
        ` : '<div></div>'}
        <span class="upload-time">${escapeHtml(dateString)}</span>
      </div>
      <div class="script-card-stats">
        <span class="stat-item"><span class="like-thumb">👍</span> ${(script.likes || []).length}</span>
        <span class="stat-item"><span class="dislike-thumb">👎</span> ${(script.dislikes || []).length}</span>
        <span class="script-tag">${getDisplayScriptType(script)}</span>
      </div>
    </div>
  `;

  card.addEventListener('click', () => navigate(`detail/${script.id}`));

  card.querySelector('.uploader-name-clickable')?.addEventListener('click', (e) => {
    e.stopPropagation();
    navigate(`user/${script.uploader}`);
  });

  if (!thumb && script.robloxGameId && !script.thumbnailUrl) {
    fetchRobloxThumbnail(script.robloxGameId).then(url => {
      if (!url) return;
      db.cacheRobloxThumbnail(script.id, url);
      const header = card.querySelector('.script-card-header');
      if (!header) return;
      
      const img = document.createElement('img');
      img.src = safeUrl(url);
      img.loading = 'lazy';
      img.style.cssText = 'position: absolute; top: 0; left: 0; width: 100%; height: 100%; object-fit: cover; z-index: 1;';
      
      const overlay = document.createElement('div');
      overlay.style.cssText = 'position: absolute; top: 0; left: 0; right: 0; bottom: 0; background: linear-gradient(180deg, transparent 50%, rgba(10, 10, 15, 0.85) 100%); z-index: 2;';
      
      const cube = header.querySelector('.script-card-cube');
      if (cube) cube.remove();
      
      header.appendChild(img);
      header.appendChild(overlay);
    });
  }

  return card;
}
