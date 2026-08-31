import { db, getDisplayScriptType } from '../data.js';
import { createScriptCard } from '../utils/scriptCard.js';

export function renderHome(appContainer, navigate) {
  appContainer.innerHTML = '';

  const section = document.createElement('section');
  section.className = 'home-section';

  let searchQuery = '';
  let strictSearch = false;
  let filters = {
    verified: false,
    universal: false,
    patched: false,
    keySystem: 'all',
    scriptType: 'all',
    game: '',
    owner: '',
    sortBy: 'uploadDate',
    sortOrder: 'desc'
  };

  // 1. Hero & Search Banner
  const banner = document.createElement('div');
  banner.className = 'home-banner animate-fade-in';
  banner.innerHTML = `
    <div class="hero-glow-layer"></div>
    <h1 class="banner-title">The Ultimate Roblox Script Library: Search & Download the Best Lua Scripts</h1>
    <p class="banner-subtitle" style="color: var(--text-secondary); margin-bottom: var(--space-3); max-width: 600px; margin-left: auto; margin-right: auto;">Explore our extensive collection of Roblox scripts, script hubs, and Lua scripting resources uploaded by the developer community.</p>
    <div class="banner-search-container">
      <div class="search-bar-wrapper">
        <svg class="search-icon-svg" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
        <input type="text" id="search-input" placeholder="Search for scripts..." value="" />
        <button id="search-btn" class="btn btn-primary">Search</button>
      </div>
      <div class="search-options">
        <div class="try-suggest">Try <a href="#" id="try-adopt-me">"adopt me"</a></div>
        <label class="checkbox-container">
          <input type="checkbox" id="strict-search-check" />
          <span class="checkmark"></span>
          Strict search (match exact input)
        </label>
      </div>
    </div>
    <div class="filter-actions-row">
      <button id="toggle-advanced-btn" class="btn btn-secondary">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"></line><line x1="4" y1="10" x2="4" y2="3"></line><line x1="12" y1="21" x2="12" y2="12"></line><line x1="12" y1="8" x2="12" y2="3"></line><line x1="20" y1="21" x2="20" y2="16"></line><line x1="20" y1="12" x2="20" y2="3"></line><line x1="1" y1="14" x2="7" y2="14"></line><line x1="9" y1="8" x2="15" y2="8"></line><line x1="17" y1="16" x2="23" y2="16"></line></svg>
        Advanced search filters
      </button>
    </div>
  `;

  // 2. Collapsible Advanced Filters panel
  const advancedPanel = document.createElement('div');
  advancedPanel.className = 'advanced-filter-panel collapsed';
  advancedPanel.innerHTML = `
    <div class="filter-grid">
      <div class="filter-group">
        <h3>Filter</h3>
        <div class="checkbox-list">
          <label class="checkbox-container">
            <input type="checkbox" id="filter-verified" />
            <span class="checkmark"></span> Verified creator
          </label>
          <label class="checkbox-container">
            <input type="checkbox" id="filter-universal" />
            <span class="checkmark"></span> Universal compatibility
          </label>
          <label class="checkbox-container">
            <input type="checkbox" id="filter-patched" />
            <span class="checkmark"></span> Patched scripts
          </label>
        </div>
      </div>
      <div class="filter-group">
        <h3>Key system & Type</h3>
        <select id="filter-key-system" class="form-input select-input">
          <option value="all">Key system: All</option>
          <option value="keyless">Keyless only</option>
          <option value="hasKey">Key system required</option>
        </select>
        <select id="filter-script-type" class="form-input select-input">
          <option value="all">Script type: All</option>
          <option value="Universal">Universal</option>
          <option value="Hub">Hub</option>
          <option value="Specific Game">Specific Game</option>
        </select>
      </div>
      <div class="filter-group">
        <h3>Game & Owner</h3>
        <input type="text" id="filter-game" placeholder="Search by game name" class="form-input" />
        <input type="text" id="filter-owner" placeholder="Search by owner" class="form-input" />
      </div>
      <div class="filter-group">
        <h3>Sort</h3>
        <select id="sort-by" class="form-input select-input">
          <option value="uploadDate">Sort by: Date Uploaded</option>
          <option value="views">Sort by: Views</option>
          <option value="likes">Sort by: Likes</option>
        </select>
        <select id="sort-order" class="form-input select-input">
          <option value="desc">Sort order: Descending</option>
          <option value="asc">Sort order: Ascending</option>
        </select>
      </div>
    </div>
    <div class="filter-buttons">
      <button id="apply-filters-btn" class="btn btn-primary">Save changes</button>
      <button id="reset-filters-btn" class="btn btn-secondary">Reset all</button>
    </div>
  `;

  // 3. Highlight/Stats Info cards
  const infoCards = document.createElement('div');
  infoCards.className = 'community-highlights';
  infoCards.innerHTML = `
    <div class="info-card glass-panel">
      <div class="info-icon">
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
      </div>
      <h3>Scripting Community</h3>
      <p>Join hundreds of thousands of developers already sharing their Roblox scripts and Lua code!</p>
    </div>
    <div class="info-card glass-panel">
      <div class="info-icon">
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
      </div>
      <h3>Script Library</h3>
      <p>With tens of Roblox scripts uploaded every day, our script hub collection is almost endless!</p>
    </div>
    <div class="info-card glass-panel">
      <div class="info-icon">
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z"></path><path d="M12 8v8"></path><path d="M8 12h8"></path></svg>
      </div>
      <h3>Upload Scripts</h3>
      <p>Have a new Roblox script to share? Join our scripting community and upload your Lua scripts today!</p>
    </div>
  `;

  let demoNotice = null;
  if (db.offlineMode) {
    demoNotice = document.createElement('div');
    demoNotice.className = 'glass-panel warning-border';
    demoNotice.style.marginBottom = 'var(--space-3)';
    demoNotice.innerHTML = `
      <strong>Local demo mode</strong>
      <p class="form-helper" style="margin-top:6px;">Supabase credentials are not set yet, so sign-in, uploads, and notifications run in a safe preview mode.</p>
    `;
  }

  // 4. Scripts Grid Feed Container
  const feedHeader = document.createElement('h2');
  feedHeader.className = 'feed-header-title';
  feedHeader.innerText = 'Recent Roblox Scripts';

  const scriptsGrid = document.createElement('div');
  scriptsGrid.className = 'scripts-grid';

  section.appendChild(banner);
  section.appendChild(advancedPanel);
  section.appendChild(infoCards);
  if (demoNotice) section.appendChild(demoNotice);
  section.appendChild(feedHeader);
  section.appendChild(scriptsGrid);
  appContainer.appendChild(section);

  function fetchAndRenderScripts() {
    let scripts = db.getScripts();

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      if (strictSearch) {
        scripts = scripts.filter(s => 
          s.title.toLowerCase() === q || 
          (s.gameName && s.gameName.toLowerCase() === q)
        );
      } else {
        scripts = scripts.filter(s => 
          s.title.toLowerCase().includes(q) || 
          s.description.toLowerCase().includes(q) ||
          (s.gameName && s.gameName.toLowerCase().includes(q))
        );
      }
    }

    if (filters.verified) {
      const verifiedUsers = db.getUsers().filter(u => u.verified).map(u => u.username.toLowerCase());
      scripts = scripts.filter(s => s.verifiedScript || verifiedUsers.includes(s.uploader.toLowerCase()));
    }
    if (filters.universal) {
      scripts = scripts.filter(s => s.scriptType === 'Universal');
    }
    if (filters.patched) {
      scripts = scripts.filter(s => s.description.toLowerCase().includes('patched') || (s.changelog && s.changelog.toLowerCase().includes('patched')));
    }
    if (filters.keySystem !== 'all') {
      if (filters.keySystem === 'keyless') {
        scripts = scripts.filter(s => !s.keySystem);
      } else if (filters.keySystem === 'hasKey') {
        scripts = scripts.filter(s => s.keySystem);
      }
    }
    if (filters.scriptType !== 'all') {
      scripts = scripts.filter(s => getDisplayScriptType(s) === filters.scriptType);
    }
    if (filters.game) {
      const gameQ = filters.game.toLowerCase();
      scripts = scripts.filter(s => 
        (s.gameName && s.gameName.toLowerCase().includes(gameQ)) ||
        (s.supportedGames && s.supportedGames.some(g => g.toLowerCase().includes(gameQ)))
      );
    }
    if (filters.owner) {
      const ownerQ = filters.owner.toLowerCase();
      scripts = scripts.filter(s => s.uploader.toLowerCase().includes(ownerQ));
    }

    scripts.sort((a, b) => {
      let valA, valB;
      if (filters.sortBy === 'uploadDate') {
        valA = new Date(a.timestamp || a.uploadDate || a.created_at || 0).getTime();
        valB = new Date(b.timestamp || b.uploadDate || b.created_at || 0).getTime();
      } else if (filters.sortBy === 'views') {
        valA = a.views || 0;
        valB = b.views || 0;
      } else if (filters.sortBy === 'likes') {
        valA = (a.likes || []).length;
        valB = (b.likes || []).length;
      }

      if (filters.sortOrder === 'desc') {
        return valB - valA;
      } else {
        return valA - valB;
      }
    });

    scriptsGrid.innerHTML = '';
    if (scripts.length === 0) {
      scriptsGrid.innerHTML = `
        <div class="no-scripts-found glass-panel">
          <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--text-secondary)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom: 15px;"><circle cx="12" cy="12" r="10"></circle><line x1="8" y1="12" x2="16" y2="12"></line></svg>
          <p>No scripts found matching your criteria. Try adjusting your query or filters.</p>
        </div>
      `;
      return;
    }

    // Only render the first 24 scripts initially for better performance
    const initialScripts = scripts.slice(0, 24);
    initialScripts.forEach(s => {
      scriptsGrid.appendChild(createScriptCard(s, navigate, { showUploader: true }));
    });

    // Lazy render the rest if there are more
    if (scripts.length > 24) {
      setTimeout(() => {
        scripts.slice(24).forEach(s => {
          scriptsGrid.appendChild(createScriptCard(s, navigate, { showUploader: true }));
        });
      }, 300);
    }
  }

  // Bind Listeners
  const searchInput = section.querySelector('#search-input');
  const searchBtn = section.querySelector('#search-btn');
  const strictCheck = section.querySelector('#strict-search-check');
  const tryAdoptMe = section.querySelector('#try-adopt-me');
  const toggleAdvancedBtn = section.querySelector('#toggle-advanced-btn');

  function triggerSearch() {
    searchQuery = searchInput.value;
    strictSearch = strictCheck.checked;
    fetchAndRenderScripts();
  }

  searchBtn.addEventListener('click', triggerSearch);
  searchInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') triggerSearch();
  });
  strictCheck.addEventListener('change', triggerSearch);

  tryAdoptMe.addEventListener('click', (e) => {
    e.preventDefault();
    searchInput.value = 'adopt me';
    triggerSearch();
  });

  toggleAdvancedBtn.addEventListener('click', () => {
    advancedPanel.classList.toggle('collapsed');
  });

  const filterVerified = section.querySelector('#filter-verified');
  const filterUniversal = section.querySelector('#filter-universal');
  const filterPatched = section.querySelector('#filter-patched');
  const filterKeySystem = section.querySelector('#filter-key-system');
  const filterScriptType = section.querySelector('#filter-script-type');
  const filterGame = section.querySelector('#filter-game');
  const filterOwner = section.querySelector('#filter-owner');
  const sortBy = section.querySelector('#sort-by');
  const sortOrder = section.querySelector('#sort-order');

  const applyBtn = section.querySelector('#apply-filters-btn');
  const resetBtn = section.querySelector('#reset-filters-btn');

  applyBtn.addEventListener('click', () => {
    filters.verified = filterVerified.checked;
    filters.universal = filterUniversal.checked;
    filters.patched = filterPatched.checked;
    filters.keySystem = filterKeySystem.value;
    filters.scriptType = filterScriptType.value;
    filters.game = filterGame.value;
    filters.owner = filterOwner.value;
    filters.sortBy = sortBy.value;
    filters.sortOrder = sortOrder.value;

    fetchAndRenderScripts();
    advancedPanel.classList.add('collapsed');
  });

  resetBtn.addEventListener('click', () => {
    filterVerified.checked = false;
    filterUniversal.checked = false;
    filterPatched.checked = false;
    filterKeySystem.value = 'all';
    filterScriptType.value = 'all';
    filterGame.value = '';
    filterOwner.value = '';
    sortBy.value = 'uploadDate';
    sortOrder.value = 'desc';

    filters = {
      verified: false,
      universal: false,
      patched: false,
      keySystem: 'all',
      scriptType: 'all',
      game: '',
      owner: '',
      sortBy: 'uploadDate',
      sortOrder: 'desc'
    };

    fetchAndRenderScripts();
  });

  fetchAndRenderScripts();
}
