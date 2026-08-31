import { db } from '../data.js';

export function renderBeta(appContainer, navigate) {
  appContainer.innerHTML = '';

  const section = document.createElement('section');
  section.className = 'beta-section animate-fade-in';

  section.innerHTML = `
    <h1 class="page-title">🧪 ScriptHub Beta Hub</h1>
    <p class="page-subtitle">Try out experimental features and shape the future of our platform. Report bugs and share your feedback below!</p>

    <div class="beta-grid">
      <div class="beta-card glass-panel">
        <h2>Extension Bridge</h2>
        <p>Browser-to-client execution support is being refined. When it is ready, this area will show the connection workflow.</p>
        <button class="btn btn-primary" id="btn-beta-injector">Preview Status</button>
      </div>

      <div class="beta-card glass-panel">
        <h2>Custom Forum Skins</h2>
        <p>Theme controls for gradients, panels, and typography are still experimental. We will keep the final controls simple and fast.</p>
        <button class="btn btn-secondary" id="btn-beta-skins">Theme Preview</button>
      </div>

      <div class="beta-card glass-panel">
        <h2>Script Watcher & Live Alerts</h2>
        <p>Get instant notifications when a script you follow is updated, removed, or gains traction. Real-time watchers are arriving in a future release.</p>
        <button class="btn btn-secondary" disabled>Coming Soon</button>
      </div>
    </div>

    <div class="feedback-container glass-panel" style="margin-top: 40px;">
      <h2>Submit Beta Feedback</h2>
      <form id="beta-feedback-form">
        <div class="form-group">
          <label for="feedback-category">Feature Category</label>
          <select id="feedback-category" class="form-input select-input">
            <option value="injector">Auto-Injector Extension</option>
            <option value="skins">Custom Skins</option>
            <option value="watcher">Script Watcher</option>
            <option value="other">Other Suggestions</option>
          </select>
        </div>
        <div class="form-group">
          <label for="feedback-text">Your Feedback / Bug Report</label>
          <textarea id="feedback-text" class="form-input text-area" rows="4" placeholder="Describe the bug or feature request in detail..." required></textarea>
        </div>
        <button type="submit" class="btn btn-success">Submit Feedback</button>
      </form>
      <div id="feedback-success" class="form-success hidden" style="margin-top: 15px; color: var(--success);">Your feedback has been submitted — thank you for helping shape ScriptHub!</div>
    </div>
  `;

  appContainer.appendChild(section);

  // Bind Listeners
  const feedbackForm = section.querySelector('#beta-feedback-form');
  const feedbackSuccess = section.querySelector('#feedback-success');
  const btnInjector = section.querySelector('#btn-beta-injector');
  const btnSkins = section.querySelector('#btn-beta-skins');

  btnInjector.addEventListener('click', () => {
    alert("Extension Bridge is still in preview — check back soon for the full connection workflow.");
  });

  btnSkins.addEventListener('click', () => {
    alert("Custom skins are still being polished. In the meantime, use the theme toggle in the header.");
  });

  feedbackForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const category = section.querySelector('#feedback-category').value;
    const text = section.querySelector('#feedback-text').value.trim();

    const currentUser = db.getCurrentUser();
    const actor = currentUser ? currentUser.username : "Anonymous";

    // Log feedback in audit logs
    await db.logAction("Beta Feedback", `Feedback on [${category}]: "${text.substring(0, 50)}..."`, actor);

    // Reset form
    feedbackForm.reset();
    feedbackSuccess.classList.remove('hidden');
    setTimeout(() => {
      feedbackSuccess.classList.add('hidden');
    }, 4000);
  });
}
