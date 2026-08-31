import { db } from '../data.js';

export function renderExecutors(appContainer, navigate) {
  appContainer.innerHTML = '';

  const section = document.createElement('section');
  section.className = 'executors-section animate-fade-in';

  section.innerHTML = `
    <h1 class="page-title">Roblox Script Executors & Exploit Directory</h1>
    <p class="page-subtitle">Check the live status, UNC support scores, and technical details of popular Roblox script executors and exploits. Find the best tools to run your Lua scripts safely.</p>

    <!-- Filter & Search Controls -->
    <div class="glass-panel" style="margin-bottom: var(--space-3); padding: var(--space-2);">
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; margin-bottom: 12px;">
        <div class="form-group" style="margin-bottom: 0;">
          <label style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em;">Search Executor</label>
          <div class="search-bar-wrapper" style="margin-bottom: 0; padding: 0 var(--space-1); border-radius: var(--radius-sm);">
            <input type="text" id="exec-search-input" placeholder="Search by name..." style="padding: 8px 0; font-size: 13px;" />
          </div>
        </div>
        <div class="form-group" style="margin-bottom: 0;">
          <label style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em;">Platform</label>
          <select id="exec-filter-platform" class="form-input select-input" style="padding: 8px 12px; font-size: 13px;">
            <option value="all">All Platforms</option>
            <option value="Windows">Windows</option>
            <option value="Android">Android</option>
            <option value="macOS">macOS</option>
            <option value="iOS">iOS</option>
          </select>
        </div>
        <div class="form-group" style="margin-bottom: 0;">
          <label style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em;">Status</label>
          <select id="exec-filter-status" class="form-input select-input" style="padding: 8px 12px; font-size: 13px;">
            <option value="all">All Statuses</option>
            <option value="updated">Updated / Online</option>
            <option value="patched">Patched / Offline</option>
            <option value="detected">Detected</option>
          </select>
        </div>
        <div class="form-group" style="margin-bottom: 0;">
          <label style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em;">Pricing</label>
          <select id="exec-filter-price" class="form-input select-input" style="padding: 8px 12px; font-size: 13px;">
            <option value="all">All</option>
            <option value="free">Free</option>
            <option value="paid">Paid</option>
          </select>
        </div>
      </div>

      <div style="display: flex; flex-wrap: wrap; gap: var(--space-2); border-top: 1px solid var(--border-color); padding-top: 12px; align-items: center; justify-content: space-between;">
        <div style="display: flex; gap: 16px;">
          <label class="checkbox-container">
            <input type="checkbox" id="exec-filter-decompiler" />
            <span class="checkmark"></span> Decompiler
          </label>
          <label class="checkbox-container">
            <input type="checkbox" id="exec-filter-multiinject" />
            <span class="checkmark"></span> Multi-Inject
          </label>
          <label class="checkbox-container">
            <input type="checkbox" id="exec-filter-clientmods" />
            <span class="checkmark"></span> Client Mods Bypass
          </label>
        </div>
        <button id="exec-reset-btn" class="btn btn-secondary btn-sm">Reset Filters</button>
      </div>
    </div>

    <div id="executors-loading" class="text-center" style="padding: 60px 0; color: var(--text-secondary);">
      <svg class="animate-spin" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin: 0 auto 15px auto;"><line x1="12" y1="2" x2="12" y2="6"></line><line x1="12" y1="18" x2="12" y2="22"></line><line x1="4.93" y1="4.93" x2="7.76" y2="7.76"></line><line x1="16.24" y1="16.24" x2="19.07" y2="19.07"></line><line x1="2" y1="12" x2="6" y2="12"></line><line x1="18" y1="12" x2="22" y2="12"></line><line x1="4.93" y1="19.07" x2="7.76" y2="16.24"></line><line x1="16.24" y1="7.76" x2="19.07" y2="4.93"></line></svg>
      Connecting to WhatExpsAre.Online directory...
    </div>

    <div class="executors-grid hidden" id="executors-list"></div>
  `;

  appContainer.appendChild(section);

  const loadingEl = section.querySelector('#executors-loading');
  const listContainer = section.querySelector('#executors-list');
  const searchInput = section.querySelector('#exec-search-input');
  const filterPlatform = section.querySelector('#exec-filter-platform');
  const filterStatus = section.querySelector('#exec-filter-status');
  const filterPrice = section.querySelector('#exec-filter-price');
  const filterDecompiler = section.querySelector('#exec-filter-decompiler');
  const filterMultiInject = section.querySelector('#exec-filter-multiinject');
  const filterClientMods = section.querySelector('#exec-filter-clientmods');
  const resetBtn = section.querySelector('#exec-reset-btn');

  let allExecutorsData = [];

  // Fetch from WEAO API
  fetch('https://weao.xyz/api/status/exploits')
  .then(res => {
    if (!res.ok) throw new Error('API request failed');
    return res.json();
  })
  .then(data => {
    loadingEl.classList.add('hidden');
    listContainer.classList.remove('hidden');
    allExecutorsData = data;
    applyFiltersAndRender();
  })
  .catch(err => {
    console.warn("WEAO API fetch failed (CORS or network limits), loading local registry backup: ", err);
    // Fallback: Mock mockups using the schema returned by the WEAO API
    const fallbackData = [
      {
        title: "Matcha",
        version: "1.6.0",
        updatedDate: "07/24/2025 at 4:30 AM UTC",
        uncPercentage: 75,
        free: false,
        detected: false,
        updateStatus: true,
        websitelink: "https://discord.gg/AURAHhSMxc",
        discordlink: "https://discord.gg/matchalol",
        platform: "Windows",
        cost: "$11.50 Lifetime",
        decompiler: false,
        multiInject: true,
        clientmods: false
      },
      {
        title: "Xeno",
        version: "1.2.45",
        updatedDate: "07/24/2025 at 9:26 AM UTC",
        uncPercentage: 81,
        free: true,
        detected: true,
        updateStatus: true,
        websitelink: "https://www.xeno.onl/",
        discordlink: "https://discord.gg/xe-no",
        platform: "Windows",
        cost: "Free",
        decompiler: false,
        multiInject: true,
        clientmods: true,
        keysystem: true
      },
      {
        title: "Bunni.lol",
        version: "2.2.2",
        updatedDate: "07/24/2025 at 9:19 PM UTC",
        uncPercentage: 99,
        free: true,
        detected: true,
        updateStatus: true,
        websitelink: "https://realbunni.com/",
        discordlink: "https://discord.gg/9DPW2G22cF",
        platform: "Windows",
        cost: "Free",
        decompiler: true,
        multiInject: true,
        clientmods: true,
        keysystem: true,
        suncPercentage: 100,
        sunc: {
          suncKey: "zGh9TypaSJhGuYEKmDkvAQNgse7W2N5k"
        }
      },
      {
        title: "Photon",
        version: "5.2",
        updatedDate: "07/23/2025 at 11:51 PM UTC",
        uncPercentage: 0,
        free: false,
        detected: false,
        updateStatus: true,
        websitelink: "https://photonsys.sellpass.io/",
        discordlink: "https://discord.gg/vro",
        platform: "Windows",
        cost: "$20 Lifetime",
        decompiler: false,
        multiInject: false,
        clientmods: true
      },
      {
        title: "Velocity",
        version: "1.0.2",
        updatedDate: "06/10/2026 at 2:42 PM UTC",
        uncPercentage: 99,
        suncPercentage: 94,
        free: true,
        detected: true,
        updateStatus: true,
        websitelink: "https://realvelocity.xyz/",
        discordlink: "https://discord.com/invite/velocityide",
        platform: "Windows",
        cost: "Free",
        decompiler: true,
        multiInject: true,
        clientmods: true,
        keysystem: true
      },
      {
        title: "Codex",
        version: "2.723",
        updatedDate: "06/08/2026 at 2:54 PM UTC",
        uncPercentage: 98,
        suncPercentage: 96,
        free: true,
        detected: false,
        updateStatus: true,
        websitelink: "https://codex.lol",
        discordlink: "https://discord.gg/codexlol",
        platform: "Android",
        cost: "Free",
        decompiler: true,
        multiInject: true,
        clientmods: true,
        keysystem: true
      }
    ];
    loadingEl.classList.add('hidden');
    listContainer.classList.remove('hidden');
    allExecutorsData = fallbackData;
    applyFiltersAndRender();
  });

  function applyFiltersAndRender() {
    const query = searchInput.value.toLowerCase().trim();
    const plat = filterPlatform.value;
    const stat = filterStatus.value;
    const price = filterPrice.value;
    const decomp = filterDecompiler.checked;
    const multi = filterMultiInject.checked;
    const cmods = filterClientMods.checked;

    let filtered = allExecutorsData;

    if (query) {
      filtered = filtered.filter(x => x.title.toLowerCase().includes(query));
    }
    if (plat !== 'all') {
      filtered = filtered.filter(x => x.platform && x.platform.toLowerCase().includes(plat.toLowerCase()));
    }
    if (stat !== 'all') {
      filtered = filtered.filter(x => {
        if (stat === 'updated') return x.updateStatus && !x.detected;
        if (stat === 'patched') return !x.updateStatus;
        if (stat === 'detected') return x.detected;
        return true;
      });
    }
    if (price !== 'all') {
      filtered = filtered.filter(x => {
        if (price === 'free') return x.free === true;
        if (price === 'paid') return x.free === false;
        return true;
      });
    }
    if (decomp) {
      filtered = filtered.filter(x => x.decompiler === true);
    }
    if (multi) {
      filtered = filtered.filter(x => x.multiInject === true);
    }
    if (cmods) {
      filtered = filtered.filter(x => x.clientmods === true);
    }

    renderData(filtered);
  }

  // Bind change listeners
  [searchInput, filterPlatform, filterStatus, filterPrice, filterDecompiler, filterMultiInject, filterClientMods].forEach(el => {
    el.addEventListener('input', applyFiltersAndRender);
  });

  resetBtn.addEventListener('click', () => {
    searchInput.value = '';
    filterPlatform.value = 'all';
    filterStatus.value = 'all';
    filterPrice.value = 'all';
    filterDecompiler.checked = false;
    filterMultiInject.checked = false;
    filterClientMods.checked = false;
    applyFiltersAndRender();
  });

  function renderData(exploits) {
    listContainer.innerHTML = '';

    if (exploits.length === 0) {
      listContainer.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 40px; color: var(--text-secondary);">
          No executors found matching the selected filters.
        </div>
      `;
      return;
    }
    
    exploits.forEach(exec => {
      // Determine status from updateStatus and detected fields
      let statusText = 'Updated';
      let statusClass = 'status-updated';

      if (!exec.updateStatus) {
        statusText = 'Patched';
        statusClass = 'status-patched';
      } else if (exec.detected) {
        statusText = 'Detected';
        statusClass = 'status-patched'; // Highlight detection as alert state
      }

      const card = document.createElement('div');
      card.className = 'executor-card glass-panel';
      
      const uncVal = exec.uncPercentage || 0;
      const suncVal = exec.suncPercentage || 0;

      // Extract logo if present in slug
      const logoUrl = exec.slug && exec.slug.logo ? exec.slug.logo : '';
      const fallbackInitial = exec.title.charAt(0);

      // Unique card ID to handle details collapse
      const detailsId = `details-${exec._id || exec.title.toLowerCase().replace(/[^a-z0-9]/g, '')}`;

      card.innerHTML = `
        <div class="executor-header">
          ${logoUrl ? `
            <img src="${logoUrl}" alt="${exec.title} Logo" style="width: 40px; height: 40px; border-radius: var(--radius-sm); border: 1px solid var(--border-color); object-fit: cover;" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
          ` : ''}
          <div class="executor-icon" style="${logoUrl ? 'display: none;' : 'display: flex;'} font-weight: bold; color: var(--accent-color);">${fallbackInitial}</div>
          <div class="executor-title-area">
            <h2 class="executor-name" style="margin: 0; font-size: 16px; font-weight: 600; color: var(--text-primary);">${exec.title}</h2>
            <span class="executor-version" style="color: var(--text-secondary); font-size: 11px;">v${exec.version || '1.0'}</span>
          </div>
          <span class="status-badge ${statusClass}" style="font-size: 10px; font-weight: 500;">${statusText}</span>
        </div>

        <div class="executor-body" style="display: flex; flex-direction: column; gap: 12px; margin-top: 6px;">
          <div style="display: flex; flex-wrap: wrap; gap: 6px;">
            <span class="script-tag" style="background-color: rgba(124, 58, 237, 0.05); border-color: rgba(124, 58, 237, 0.2); color: var(--text-secondary);">${exec.platform || 'Windows'}</span>
            <span class="script-tag" style="background-color: var(--bg-hover);">${exec.cost || (exec.free ? 'Free' : 'Paid')}</span>
            ${exec.keysystem ? `<span class="script-tag" style="background-color: rgba(245, 158, 11, 0.05); border-color: rgba(245, 158, 11, 0.2); color: var(--warning);">Key System</span>` : ''}
          </div>

          <!-- Progress bar for UNC -->
          <div class="unc-progress-group">
            <div style="display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 4px;">
              <span class="spec-label">UNC Score:</span>
              <span class="spec-value">${uncVal > 0 ? `${uncVal}%` : 'N/A'}</span>
            </div>
            <div style="height: 6px; background-color: var(--bg-primary); border: 1px solid var(--border-color); border-radius: 3px; overflow: hidden;">
              <div style="width: ${uncVal}%; height: 100%; background-color: var(--accent-color); border-radius: 3px;"></div>
            </div>
          </div>

          <!-- Progress bar for sUNC -->
          ${suncVal > 0 ? `
          <div class="sunc-progress-group" style="margin-top: -4px;">
            <div style="display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 4px;">
              <span class="spec-label">sUNC Score:</span>
              <span class="spec-value">${suncVal}%</span>
            </div>
            <div style="height: 6px; background-color: var(--bg-primary); border: 1px solid var(--border-color); border-radius: 3px; overflow: hidden;">
              <div style="width: ${suncVal}%; height: 100%; background-color: #a855f7; border-radius: 3px;"></div>
            </div>
          </div>
          ` : ''}

          <!-- Accordion Toggle -->
          <button class="btn btn-secondary btn-sm" id="toggle-${detailsId}" style="width: 100%; font-size: 11px; padding: 4px 8px; justify-content: space-between;">
            <span>Technical Specifications</span>
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="chevron-icon"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>

          <!-- Accordion Details (Collapsed by default) -->
          <div id="${detailsId}" class="hidden" style="border-top: 1px solid var(--border-color); padding-top: 10px; display: flex; flex-direction: column; gap: 8px; font-size: 12px;">
            ${exec.rbxversion ? `
              <div style="display: flex; justify-content: space-between;">
                <span style="color: var(--text-secondary);">Roblox Support:</span>
                <span style="font-family: var(--font-mono); font-size: 10px; color: var(--text-primary); max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${exec.rbxversion}">${exec.rbxversion}</span>
              </div>
            ` : ''}
            
            <div style="display: flex; justify-content: space-between;">
              <span style="color: var(--text-secondary);">Decompiler:</span>
              <span style="font-weight: 500; color: ${exec.decompiler ? 'var(--success)' : 'var(--text-secondary)'};">${exec.decompiler ? 'Supported' : 'No'}</span>
            </div>
            <div style="display: flex; justify-content: space-between;">
              <span style="color: var(--text-secondary);">Multi-Instance:</span>
              <span style="font-weight: 500; color: ${exec.multiInject ? 'var(--success)' : 'var(--text-secondary)'};">${exec.multiInject ? 'Supported' : 'No'}</span>
            </div>
            <div style="display: flex; justify-content: space-between;">
              <span style="color: var(--text-secondary);">Bypasses Client Bans:</span>
              <span style="font-weight: 500; color: ${exec.clientmods ? 'var(--success)' : 'var(--text-secondary)'};">${exec.clientmods ? 'Yes' : 'No'}</span>
            </div>
            ${exec.raknet ? `
              <div style="display: flex; justify-content: space-between;">
                <span style="color: var(--text-secondary);">Raknet Support:</span>
                <span style="font-weight: 500; color: var(--success);">Yes</span>
              </div>
            ` : ''}

            ${exec.sunc && exec.sunc.suncKey ? `
              <div style="margin-top: 4px; padding: 6px; background-color: var(--bg-primary); border: 1px solid var(--border-color); border-radius: var(--radius-sm);">
                <div style="font-size: 10px; color: var(--text-secondary); margin-bottom: 2px;">sUNC Key (Click to Copy)</div>
                <div class="sunc-key-copy" style="font-family: var(--font-mono); font-size: 10px; color: var(--text-primary); cursor: pointer; word-break: break-all;" data-key="${exec.sunc.suncKey}">${exec.sunc.suncKey}</div>
              </div>
            ` : ''}

            ${exec.updatedDate ? `
              <div style="font-size: 10px; color: var(--text-secondary); text-align: right; margin-top: 4px;">
                Updated: ${exec.updatedDate}
              </div>
            ` : ''}
          </div>
        </div>

        <div class="executor-footer" style="margin-top: auto; display: flex; flex-direction: column; gap: 8px;">
          <a href="${exec.websitelink || '#'}" target="_blank" class="btn btn-primary btn-block text-center" style="font-size: 13px; font-weight: 500;">Visit Official Site</a>
          
          <div style="display: grid; grid-template-columns: 1fr ${exec.purchaselink ? '1fr' : ''}; gap: 8px;">
            ${exec.discordlink ? `
              <a href="${exec.discordlink}" target="_blank" class="btn btn-secondary text-center" style="font-size: 12px; padding: 6px 12px;">
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style="color: #5865F2;"><path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.094 13.094 0 0 1-1.873-.894.077.077 0 0 1-.008-.128c.126-.093.252-.19.372-.287a.075.075 0 0 1 .077-.011c3.92 1.793 8.18 1.793 12.061 0a.073.073 0 0 1 .078.009c.12.099.246.195.373.289a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.894.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.156-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.156 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.156-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.156 2.418z"/></svg>
                Discord
              </a>
            ` : ''}
            ${exec.purchaselink ? `
              <a href="${exec.purchaselink}" target="_blank" class="btn btn-success text-center" style="font-size: 12px; padding: 6px 12px; background-color: var(--success); color: white;">
                Purchase
              </a>
            ` : ''}
          </div>
        </div>
      `;

      // Accordion toggle action
      const toggleBtn = card.querySelector(`#toggle-${detailsId}`);
      const detailsBox = card.querySelector(`#${detailsId}`);
      toggleBtn.addEventListener('click', () => {
        const isHidden = detailsBox.classList.contains('hidden');
        if (isHidden) {
          detailsBox.classList.remove('hidden');
          toggleBtn.querySelector('.chevron-icon').style.transform = 'rotate(180deg)';
        } else {
          detailsBox.classList.add('hidden');
          toggleBtn.querySelector('.chevron-icon').style.transform = 'rotate(0deg)';
        }
      });

      // sUNC key click-to-copy action
      const copyEl = card.querySelector('.sunc-key-copy');
      if (copyEl) {
        copyEl.addEventListener('click', (e) => {
          e.stopPropagation();
          const key = copyEl.getAttribute('data-key');
          navigator.clipboard.writeText(key).then(() => {
            const originalText = copyEl.innerText;
            copyEl.innerText = 'Copied to Clipboard!';
            copyEl.style.color = 'var(--success)';
            setTimeout(() => {
              copyEl.innerText = key;
              copyEl.style.color = 'var(--text-primary)';
            }, 1500);
          }).catch(err => {
            console.error('Failed to copy key: ', err);
          });
        });
      }

      listContainer.appendChild(card);
    });
  }
}

