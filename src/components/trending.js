import { db } from '../data.js';
import { createScriptCard } from '../utils/scriptCard.js';

export function renderTrending(appContainer, navigate) {
  appContainer.innerHTML = '';

  const section = document.createElement('section');
  section.className = 'trending-section animate-fade-in';

  section.innerHTML = `
    <h1 class="page-title">Trending Roblox Scripts</h1>
    <p class="page-subtitle">Discover the most popular Roblox scripts and trending Lua scripts based on real community views.</p>
    <div class="scripts-grid" id="trending-grid"></div>
  `;

  appContainer.appendChild(section);

  const trendingGrid = section.querySelector('#trending-grid');
  const scripts = [...db.getScripts()].sort((a, b) => (b.views || 0) - (a.views || 0));

  if (scripts.length === 0) {
    trendingGrid.innerHTML = `
      <div class="no-scripts-found glass-panel">
        <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--text-secondary)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom: 15px;"><circle cx="12" cy="12" r="10"></circle><line x1="8" y1="12" x2="16" y2="12"></line></svg>
        <p>No scripts uploaded yet.</p>
      </div>
    `;
    return;
  }

  scripts.forEach(script => {
    trendingGrid.appendChild(createScriptCard(script, navigate, { showUploader: true }));
  });
}
