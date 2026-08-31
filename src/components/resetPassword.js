import { db } from '../data.js';
import { validatePassword } from '../security.js';
import { escapeHtml } from '../utils/sanitize.js';

export function renderResetPassword(appContainer, navigate) {
  appContainer.innerHTML = '';

  // Security check: only allow password reset if in legitimate password recovery state
  // This ensures the reset page is ONLY accessible via the Supabase confirmation email link
  // which sets the PASSWORD_RECOVERY auth state.
  const isPasswordRecovery = db.isPasswordRecovery();
  const hasRecoveryToken = window.location.hash.includes('access_token=') || 
                          window.location.hash.includes('recovery_token=') ||
                          window.location.hash.includes('type=recovery');
  
  if (!isPasswordRecovery && !hasRecoveryToken) {
    const errorSection = document.createElement('section');
    errorSection.className = 'auth-section animate-fade-in';
    errorSection.innerHTML = `
      <div class="auth-card-container glass-panel">
        <div style="padding: 22px 22px 26px;">
          <h2 style="margin-bottom:12px; color:var(--danger);">Invalid Access</h2>
          <p style="margin-bottom:20px;">This page can only be accessed through a legitimate password reset email. Please request a password reset from the sign-in page.</p>
          <button id="go-to-auth" class="btn btn-primary btn-block">Go to Sign In</button>
        </div>
      </div>
    `;
    errorSection.querySelector('#go-to-auth').addEventListener('click', () => navigate('auth'));
    appContainer.appendChild(errorSection);
    return;
  }

  const section = document.createElement('section');
  section.className = 'auth-section animate-fade-in';

  const email = db.getAuthEmail();

  section.innerHTML = `
    <div class="auth-card-container glass-panel">
      <div style="padding: 22px 22px 26px;">
        <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:12px; margin-bottom:12px;">
          <div>
            <h2 style="margin-bottom:6px;">Set a new password</h2>
            <p class="form-desc" style="margin-bottom:0;">You can now set a new password for your account${email ? ` (<strong>${escapeHtml(email)}</strong>)` : ''}.</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="back-to-auth-btn">Sign In</button>
        </div>

        <form id="reset-password-form" class="auth-form active-form" style="display:flex;">
          <div class="form-group">
            <label for="reset-new-password">New Password</label>
            <input type="password" id="reset-new-password" class="form-input" placeholder="••••••••" required minlength="8" maxlength="128" autocomplete="new-password" />
            <small class="form-helper">At least 8 characters. Avoid quotes, semicolons, and script tags.</small>
          </div>

          <div class="form-group">
            <label for="reset-confirm-password">Confirm New Password</label>
            <input type="password" id="reset-confirm-password" class="form-input" placeholder="••••••••" required minlength="8" maxlength="128" autocomplete="new-password" />
          </div>

          <div class="form-error" id="reset-error"></div>
          <div class="form-success" id="reset-success"></div>

          <button type="submit" class="btn btn-primary btn-block btn-lg" id="reset-submit-btn">Update Password</button>
        </form>
      </div>
    </div>
  `;

  appContainer.appendChild(section);

  const form = section.querySelector('#reset-password-form');
  const errorBox = section.querySelector('#reset-error');
  const successBox = section.querySelector('#reset-success');
  const newPasswordInput = section.querySelector('#reset-new-password');
  const confirmPasswordInput = section.querySelector('#reset-confirm-password');
  const submitBtn = section.querySelector('#reset-submit-btn');
  const backBtn = section.querySelector('#back-to-auth-btn');

  backBtn.addEventListener('click', () => navigate('auth'));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.innerText = '';
    successBox.innerText = '';

    const newPassword = newPasswordInput.value;
    const confirmPassword = confirmPasswordInput.value;

    const passCheck = validatePassword(newPassword);
    if (!passCheck.valid) {
      errorBox.innerText = passCheck.error;
      return;
    }

    if (newPassword !== confirmPassword) {
      errorBox.innerText = 'Passwords do not match.';
      return;
    }

    submitBtn.disabled = true;
    const result = await db.updateAccount({ newPassword });
    if (result.error) {
      errorBox.innerText = result.error;
      submitBtn.disabled = false;
      return;
    }

    db.clearPasswordRecoveryState();
    successBox.innerText = 'Password updated successfully. You can now sign in with your new password.';
    newPasswordInput.value = '';
    confirmPasswordInput.value = '';
    await db.logout();
    navigate('auth');
  });
}
