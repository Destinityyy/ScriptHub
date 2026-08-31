import { db, fetchRobloxThumbnail, canUserUpload, getUploadWaitMessage } from '../data.js';

export function renderUpload(appContainer, navigate) {
  appContainer.innerHTML = '';

  const currentUser = db.getCurrentUser();

  if (!currentUser) {
    const errorBox = document.createElement('div');
    errorBox.className = 'auth-required-box glass-panel text-center';
    errorBox.innerHTML = `
      <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--danger)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom:15px;"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
      <h2>Authentication Required</h2>
      <p>You must be signed in to upload scripts to the ScriptHub community.</p>
      <div class="auth-buttons" style="margin-top: 20px;">
        <button id="go-to-login" class="btn btn-primary">Sign In / Sign Up</button>
      </div>
    `;
    errorBox.querySelector('#go-to-login').addEventListener('click', () => {
      navigate('auth');
    });
    appContainer.appendChild(errorBox);
    return;
  }

  if (!canUserUpload(currentUser)) {
    const waitMsg = getUploadWaitMessage(currentUser);
    appContainer.innerHTML = `
      <div class="auth-required-box glass-panel text-center animate-fade-in">
        <h2>Upload Locked</h2>
        <p>${waitMsg}</p>
        <button id="go-home-upload" class="btn btn-primary" style="margin-top:15px;">Back to Home</button>
      </div>
    `;
    appContainer.querySelector('#go-home-upload').addEventListener('click', () => navigate('home'));
    return;
  }

  const section = document.createElement('section');
  section.className = 'upload-section animate-fade-in';

  const isVerifiedUser = currentUser.verified || currentUser.rank !== 'User';

  section.innerHTML = `
    <h1 class="page-title">Upload a Roblox Script</h1>
    <p class="page-subtitle">Publish your Roblox Lua scripts, script hubs, and scripting resources to our library. Make sure to review our community posting rules.</p>

    <div class="upload-container glass-panel">
      <form id="upload-form">
        <div class="form-row">
          <div class="form-group col-md-12">
            <label for="script-title">Script Title <span class="required">*</span></label>
            <input type="text" id="script-title" class="form-input" placeholder="e.g. CanHub V2 150 GAMES KEYLESS Script hub" required />
          </div>
        </div>

        <div class="form-row">
          <div class="form-group col-md-12">
            <label for="script-description">Description <span class="required">*</span></label>
            <textarea id="script-description" class="form-input text-area" rows="6" placeholder="Explain features, hotkeys, custom controls, and support..." required></textarea>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group col-md-12">
            <label for="script-code">Lua Script Code <span class="required">*</span></label>
            <textarea id="script-code" class="form-input code-area" rows="8" placeholder='loadstring(game:HttpGet("..."))()' required></textarea>
            <small class="form-helper">Ensure script compiles cleanly and does not load third-party installers.</small>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group col-md-6">
            <label for="roblox-game-id">Roblox Game ID</label>
            <input type="text" id="roblox-game-id" class="form-input" placeholder="e.g. 142823291" />
            <small class="form-helper">The number from roblox.com/games/<strong>THIS_NUMBER</strong>/... - auto-fetches the game thumbnail.</small>
          </div>
          <div class="form-group col-md-6">
            <label for="script-thumbnail">Custom Thumbnail Image URL</label>
            <input type="url" id="script-thumbnail" class="form-input" placeholder="Optional - overrides Roblox thumbnail" />
            <small class="form-helper">Custom thumbnails always take priority over Roblox game thumbnails.</small>
          </div>
        </div>
        <div id="roblox-thumbnail-preview" class="roblox-thumbnail-preview hidden"></div>

        <div class="form-row flex-row">
          <div class="form-group">
            <label class="toggle-container">
              <input type="checkbox" id="key-system-toggle" />
              <span class="toggle-slider"></span>
              Requires Key System
            </label>
          </div>

          ${isVerifiedUser ? `
          <div class="form-group">
            <label class="toggle-container">
              <input type="checkbox" id="verify-script-toggle" checked />
              <span class="toggle-slider"></span>
              Toggle Script Verification Badge
            </label>
          </div>
          ` : ''}
        </div>

        <div class="form-row hidden" id="key-system-fields">
          <div class="form-group col-md-12">
            <label for="key-link">Key Link <span class="required">*</span></label>
            <input type="text" id="key-link" class="form-input" placeholder="e.g. https://linkvertise.com/getkey" />
            <small class="form-helper error-msg" id="key-link-warning"></small>
            <small class="form-helper">The key link must only lead to the key system bypass/generator.</small>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group col-md-6">
            <label for="script-type">Script Type</label>
            <select id="script-type" class="form-input select-input">
              <option value="Universal">Universal</option>
              <option value="Hub">Hub</option>
              <option value="Specific Game">Specific Game</option>
            </select>
          </div>
          <div class="form-group col-md-6 hidden" id="specific-game-field">
            <label for="game-name">Game Name <span class="required">*</span></label>
            <input type="text" id="game-name" class="form-input" placeholder="e.g. Adopt Me!" />
          </div>
        </div>

        <div class="form-row">
          <div class="form-group col-md-12">
            <label for="supported-games">Supported Games List (Comma separated)</label>
            <input type="text" id="supported-games" class="form-input" placeholder="e.g. 3008, Arsenal, Fisch" />
            <small class="form-helper">Optional for Universal scripts. Recommended for Hub scripts listing multiple games.</small>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group col-md-12">
            <label for="script-changelog">Changelog</label>
            <textarea id="script-changelog" class="form-input text-area" rows="3" placeholder="v1.0.0: Initial release"></textarea>
          </div>
        </div>

        <div class="form-error" id="form-error-summary"></div>

        <div class="form-actions">
          <button type="submit" class="btn btn-primary btn-lg">Publish Script</button>
          <button type="button" id="cancel-upload" class="btn btn-secondary btn-lg">Cancel</button>
        </div>
      </form>
    </div>
  `;

  const form = section.querySelector('#upload-form');
  const keyToggle = section.querySelector('#key-system-toggle');
  const keyFields = section.querySelector('#key-system-fields');
  const keyLinkInput = section.querySelector('#key-link');
  const keyLinkWarning = section.querySelector('#key-link-warning');
  
  const scriptTypeSelect = section.querySelector('#script-type');
  const specificGameField = section.querySelector('#specific-game-field');
  const gameNameInput = section.querySelector('#game-name');

  const cancelBtn = section.querySelector('#cancel-upload');
  const errorSummary = section.querySelector('#form-error-summary');

  keyToggle.addEventListener('change', () => {
    if (keyToggle.checked) {
      keyFields.classList.remove('hidden');
      keyLinkInput.required = true;
    } else {
      keyFields.classList.add('hidden');
      keyLinkInput.required = false;
      keyLinkInput.value = '';
      keyLinkWarning.innerText = '';
    }
  });

  scriptTypeSelect.addEventListener('change', () => {
    if (scriptTypeSelect.value === 'Specific Game') {
      specificGameField.classList.remove('hidden');
      gameNameInput.required = true;
    } else {
      specificGameField.classList.add('hidden');
      gameNameInput.required = false;
      gameNameInput.value = '';
    }
  });

  keyLinkInput.addEventListener('input', () => {
    const val = keyLinkInput.value;
    if (val.includes('discord.gg') || val.includes('discord.com/invite')) {
      keyLinkWarning.innerText = 'WARNING: Key system link fields are reserved for bypass sites, not Discord invitations.';
      keyLinkWarning.style.color = 'var(--warning)';
    } else {
      keyLinkWarning.innerText = '';
    }
  });

  cancelBtn.addEventListener('click', () => {
    navigate('home');
  });

  const robloxGameIdInput = section.querySelector('#roblox-game-id');
  const thumbnailPreview = section.querySelector('#roblox-thumbnail-preview');
  let previewTimeout;

  robloxGameIdInput.addEventListener('input', () => {
    clearTimeout(previewTimeout);
    const id = robloxGameIdInput.value.trim();
    if (!id) {
      thumbnailPreview.classList.add('hidden');
      thumbnailPreview.innerHTML = '';
      return;
    }
    previewTimeout = setTimeout(async () => {
      thumbnailPreview.innerHTML = '<span class="form-helper">Loading preview...</span>';
      thumbnailPreview.classList.remove('hidden');
      const url = await fetchRobloxThumbnail(id);
      if (url) {
        thumbnailPreview.innerHTML = `<img src="${url}" alt="Roblox thumbnail preview" style="max-width:200px;border-radius:8px;border:1px solid var(--border-color);" /><span class="form-helper">Roblox game thumbnail preview</span>`;
      } else {
        thumbnailPreview.innerHTML = '<span class="form-helper" style="color:var(--danger);">Could not load thumbnail for this ID.</span>';
      }
    }, 500);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorSummary.innerText = '';

    const title = section.querySelector('#script-title').value.trim();
    const description = section.querySelector('#script-description').value.trim();
    const code = section.querySelector('#script-code').value.trim();
    const isKeySystem = keyToggle.checked;
    const keyLink = keyLinkInput.value.trim();
    const scriptType = scriptTypeSelect.value;
    const gameName = gameNameInput.value.trim();
    const changelog = section.querySelector('#script-changelog').value.trim();
    const thumbnailUrl = section.querySelector('#script-thumbnail').value.trim();
    const robloxGameId = section.querySelector('#roblox-game-id').value.trim();
    
    let supported = [];
    const supVal = section.querySelector('#supported-games').value.trim();
    if (supVal) {
      supported = supVal.split(',').map(s => s.trim()).filter(s => s.length > 0);
    }
    if (scriptType === 'Specific Game' && gameName && !supported.includes(gameName)) {
      supported.unshift(gameName);
    }

    const verifyToggle = section.querySelector('#verify-script-toggle');
    const isScriptVerified = verifyToggle ? verifyToggle.checked : false;

    if (isKeySystem && !keyLink) {
      errorSummary.innerText = 'Key link is required when Key System is enabled.';
      return;
    }

    if (scriptType === 'Specific Game' && !gameName) {
      errorSummary.innerText = 'Game name is required for specific game scripts.';
      return;
    }

    const config = db.getOwnerConfig();
    const blacklistWords = config.blacklists.words || [];
    for (let word of blacklistWords) {
      if (title.toLowerCase().includes(word) || description.toLowerCase().includes(word) || code.toLowerCase().includes(word)) {
        errorSummary.innerText = `Your script post contains blacklisted content: "${word}".`;
        return;
      }
    }

    const scriptId = title.toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') + '-' + Date.now() + '-' + Math.floor(Math.random() * 1000);

    let robloxThumbnailUrl = '';
    if (robloxGameId) {
      robloxThumbnailUrl = await fetchRobloxThumbnail(robloxGameId) || '';
    }

    const newScript = {
      id: scriptId,
      title: title,
      description: description,
      code: code,
      uploader: currentUser.username,
      views: 0,
      likes: [],
      dislikes: [],
      favorites: [],
      supportedGames: supported,
      keySystem: isKeySystem,
      keyLink: keyLink,
      scriptType: scriptType,
      gameName: scriptType === 'Specific Game' ? gameName : '',
      type: scriptType,
      verifiedScript: isScriptVerified,
      changelog: changelog,
      timestamp: new Date().toISOString(),
      thumbnailUrl: thumbnailUrl,
      robloxGameId: robloxGameId,
      robloxThumbnailUrl: robloxThumbnailUrl
    };

    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.innerText = 'Publishing...';

    const scripts = db.getScripts();
    const scriptsWithNew = [...scripts, newScript];
    
    const result = await db.saveScripts(scriptsWithNew);

    if (result.error) {
      submitBtn.disabled = false;
      submitBtn.innerText = 'Publish Script';
      errorSummary.innerText = `Failed to save script: ${result.error.message || result.error}. Please try again.`;
      return;
    }

    await db.logAction("Upload Script", `Uploaded script "${title}"`, currentUser.username);
    navigate(`detail/${scriptId}`);
  });

  appContainer.appendChild(section);
}
