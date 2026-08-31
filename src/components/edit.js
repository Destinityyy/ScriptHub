import { db, fetchRobloxThumbnail, getDisplayScriptType, isStaffOrHigher } from '../data.js';

function getEditScriptType(script) {
  return getDisplayScriptType(script);
}

export function renderEdit(appContainer, navigate, scriptId) {
  appContainer.innerHTML = '';

  const currentUser = db.getCurrentUser();
  if (!currentUser) {
    navigate('auth');
    return;
  }

  const script = db.getScript(scriptId);
  if (!script) {
    navigate('home');
    return;
  }

  const isOwner = script.uploader === currentUser.username;
  const isStaff = isStaffOrHigher(currentUser.rank);
  if (!isOwner && !isStaff) {
    appContainer.innerHTML = `
      <div class="auth-required-box glass-panel text-center">
        <h2>Access Denied</h2>
        <p>You don't have permission to edit this script.</p>
        <button id="go-back" class="btn btn-primary" style="margin-top:15px;">Go Back</button>
      </div>
    `;
    appContainer.querySelector('#go-back').addEventListener('click', () => navigate(`detail/${scriptId}`));
    return;
  }

  const section = document.createElement('section');
  section.className = 'upload-section animate-fade-in';
  const isVerifiedUser = currentUser.verified || currentUser.rank !== 'User';

  section.innerHTML = `
    <h1 class="page-title">Edit Script</h1>
    <p class="page-subtitle">Update your script details. Changes are saved immediately.</p>

    <div class="upload-container glass-panel">
      <form id="edit-form">
        <div class="form-row">
          <div class="form-group col-md-12">
            <label for="script-title">Script Title <span class="required">*</span></label>
            <input type="text" id="script-title" class="form-input" value="${escapeAttr(script.title)}" required />
          </div>
        </div>

        <div class="form-row">
          <div class="form-group col-md-12">
            <label for="script-description">Description <span class="required">*</span></label>
            <textarea id="script-description" class="form-input text-area" rows="6" required>${escapeHtml(script.description)}</textarea>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group col-md-12">
            <label for="script-code">Lua Script Code <span class="required">*</span></label>
            <textarea id="script-code" class="form-input code-area" rows="8" required>${escapeHtml(script.code)}</textarea>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group col-md-6">
            <label for="roblox-game-id">Roblox Game ID</label>
            <input type="text" id="roblox-game-id" class="form-input" value="${escapeAttr(script.robloxGameId || '')}" placeholder="e.g. 142823291" />
            <small class="form-helper">Place ID from the Roblox game URL. Used for thumbnail if no custom image is set.</small>
          </div>
          <div class="form-group col-md-6">
            <label for="script-thumbnail">Custom Thumbnail Image URL</label>
            <input type="url" id="script-thumbnail" class="form-input" value="${escapeAttr(script.thumbnailUrl || '')}" placeholder="Overrides Roblox game thumbnail" />
            <small class="form-helper">Custom thumbnails always take priority over Roblox game thumbnails.</small>
          </div>
        </div>

        <div class="form-row flex-row">
          <div class="form-group">
            <label class="toggle-container">
              <input type="checkbox" id="key-system-toggle" ${script.keySystem ? 'checked' : ''} />
              <span class="toggle-slider"></span>
              Requires Key System
            </label>
          </div>
          ${isVerifiedUser ? `
          <div class="form-group">
            <label class="toggle-container">
              <input type="checkbox" id="verify-script-toggle" ${script.verifiedScript ? 'checked' : ''} />
              <span class="toggle-slider"></span>
              Script Verification Badge
            </label>
          </div>
          ` : ''}
        </div>

        <div class="form-row ${script.keySystem ? '' : 'hidden'}" id="key-system-fields">
          <div class="form-group col-md-12">
            <label for="key-link">Key Link</label>
            <input type="text" id="key-link" class="form-input" value="${escapeAttr(script.keyLink || '')}" />
          </div>
        </div>

        <div class="form-row">
          <div class="form-group col-md-6">
            <label for="script-type">Script Type</label>
            <select id="script-type" class="form-input select-input">
              <option value="Universal" ${getEditScriptType(script) === 'Universal' ? 'selected' : ''}>Universal</option>
              <option value="Hub" ${getEditScriptType(script) === 'Hub' ? 'selected' : ''}>Hub</option>
              <option value="Specific Game" ${getEditScriptType(script) === 'Specific Game' ? 'selected' : ''}>Specific Game</option>
            </select>
          </div>
          <div class="form-group col-md-6 ${getEditScriptType(script) === 'Specific Game' ? '' : 'hidden'}" id="specific-game-field">
            <label for="game-name">Game Name</label>
            <input type="text" id="game-name" class="form-input" value="${escapeAttr(script.gameName || '')}" />
          </div>
        </div>

        <div class="form-row">
          <div class="form-group col-md-12">
            <label for="supported-games">Supported Games (comma separated)</label>
            <input type="text" id="supported-games" class="form-input" value="${escapeAttr((script.supportedGames || []).join(', '))}" />
          </div>
        </div>

        <div class="form-row">
          <div class="form-group col-md-12">
            <label for="script-changelog">Changelog</label>
            <textarea id="script-changelog" class="form-input text-area" rows="3">${escapeHtml(script.changelog || '')}</textarea>
          </div>
        </div>

        <div class="form-error" id="form-error-summary"></div>

        <div class="form-actions">
          <button type="submit" class="btn btn-primary btn-lg" id="save-btn">Save Changes</button>
          <button type="button" id="cancel-edit" class="btn btn-secondary btn-lg">Cancel</button>
        </div>
      </form>
    </div>
  `;

  const keyToggle = section.querySelector('#key-system-toggle');
  const keyFields = section.querySelector('#key-system-fields');
  const scriptTypeSelect = section.querySelector('#script-type');
  const specificGameField = section.querySelector('#specific-game-field');

  keyToggle.addEventListener('change', () => {
    keyFields.classList.toggle('hidden', !keyToggle.checked);
  });

  scriptTypeSelect.addEventListener('change', () => {
    specificGameField.classList.toggle('hidden', scriptTypeSelect.value !== 'Specific Game');
  });

  section.querySelector('#cancel-edit').addEventListener('click', () => navigate(`detail/${scriptId}`));

  section.querySelector('#edit-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorSummary = section.querySelector('#form-error-summary');
    const saveBtn = section.querySelector('#save-btn');
    errorSummary.innerText = '';
    saveBtn.disabled = true;
    saveBtn.innerText = 'Saving...';

    const title = section.querySelector('#script-title').value.trim();
    const description = section.querySelector('#script-description').value.trim();
    const code = section.querySelector('#script-code').value.trim();
    const customThumbnail = section.querySelector('#script-thumbnail').value.trim();
    const robloxGameId = section.querySelector('#roblox-game-id').value.trim();
    const scriptType = scriptTypeSelect.value;
    const gameName = section.querySelector('#game-name').value.trim();
    const verifyToggle = section.querySelector('#verify-script-toggle');

    let robloxThumbnailUrl = script.robloxThumbnailUrl || '';
    if (robloxGameId && (robloxGameId !== script.robloxGameId || !robloxThumbnailUrl)) {
      robloxThumbnailUrl = await fetchRobloxThumbnail(robloxGameId) || '';
    } else if (!robloxGameId) {
      robloxThumbnailUrl = '';
    }

    const updates = {
      title,
      description,
      code,
      thumbnailUrl: customThumbnail,
      robloxGameId: robloxGameId || '',
      robloxThumbnailUrl,
      keySystem: keyToggle.checked,
      keyLink: section.querySelector('#key-link').value.trim(),
      scriptType: scriptType,
      gameName: scriptType === 'Specific Game' ? gameName : '',
      type: scriptType,
      supportedGames: section.querySelector('#supported-games').value.split(',').map(s => s.trim()).filter(Boolean),
      verifiedScript: verifyToggle ? verifyToggle.checked : false,
      changelog: section.querySelector('#script-changelog').value.trim()
    };

    const result = await db.updateScript(scriptId, updates, currentUser.username);
    
    if (result.error) {
      saveBtn.disabled = false;
      saveBtn.innerText = 'Save Changes';
      errorSummary.innerText = `Failed to save script: ${result.error.message || result.error}. Please try again.`;
      return;
    }
    
    navigate(`detail/${scriptId}`);
  });

  appContainer.appendChild(section);
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text || '';
  return div.innerHTML;
}

function escapeAttr(text) {
  return (text || '').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}
