import { db } from '../data.js';
import { safeSessionStorage } from '../utils/storage.js';
import {
  validateEmail,
  validatePassword,
  checkLoginRateLimit,
  recordFailedLogin,
  clearLoginAttempts,
  validateUsername,
  containsMaliciousInput
} from '../security.js';
import { showPrompt } from '../utils/dialogs.js';

export function renderAuth(appContainer, navigate) {
  console.log('[Auth UI] renderAuth called');
  appContainer.innerHTML = '';

  const section = document.createElement('section');
  section.className = 'auth-section animate-fade-in';

  section.innerHTML = `
    <div class="auth-card-container glass-panel">
      <div class="auth-tabs">
        <button class="auth-tab active" id="tab-signin-btn">Sign In</button>
        <button class="auth-tab" id="tab-signup-btn">Sign Up</button>
      </div>

      <div class="auth-forms-wrapper">
        <form id="signin-form" class="auth-form active-form">
          <h2>Welcome to ScriptHub</h2>
          <p class="form-desc">Sign in to publish your Roblox scripts, favorite your favorite Lua scripts, and synchronize your scripting settings.</p>
          
          <div class="form-group">
            <label for="signin-email">Email Address</label>
            <input type="email" id="signin-email" class="form-input" placeholder="you@domain.com" required maxlength="254" autocomplete="email" />
          </div>

          <div class="form-group">
            <label for="signin-password">Password</label>
            <input type="password" id="signin-password" class="form-input" placeholder="••••••••" required maxlength="128" autocomplete="current-password" />
          </div>

          <div class="form-error" id="signin-error"></div>
          <div class="form-success" id="signin-success"></div>

          <button type="submit" class="btn btn-primary btn-block btn-lg">Sign In</button>
          <button type="button" class="btn btn-secondary btn-block" id="forgot-password-btn">Send Reset Link</button>
        </form>

        <form id="signup-form" class="auth-form">
          <h2>Create an account</h2>
          <p class="form-desc">Join our Roblox scripting community to access the script library upload panel and follow top Lua script developers.</p>

          <div class="form-group">
            <label for="signup-username">Username</label>
            <input type="text" id="signup-username" class="form-input" placeholder="Username" required maxlength="15" autocomplete="username" />
            <small class="form-helper">3 to 15 characters, letters, numbers, and underscores only.</small>
          </div>

          <div class="form-group">
            <label for="signup-email">Email Address</label>
            <input type="email" id="signup-email" class="form-input" placeholder="you@domain.com" required maxlength="254" autocomplete="email" />
          </div>

          <div class="form-group">
            <label for="signup-password">Password</label>
            <input type="password" id="signup-password" class="form-input" placeholder="••••••••" required minlength="8" maxlength="128" autocomplete="new-password" />
            <small class="form-helper">At least 8 characters. Avoid quotes, semicolons, and script tags.</small>
          </div>

          <div class="form-group">
            <label for="signup-confirm-password">Confirm Password</label>
            <input type="password" id="signup-confirm-password" class="form-input" placeholder="••••••••" required maxlength="128" autocomplete="new-password" />
          </div>

          <div class="form-error" id="signup-error"></div>
          <div class="form-success" id="signup-success"></div>

          <button type="submit" class="btn btn-success btn-block btn-lg">Create Account</button>
        </form>

        <form id="signin-otp-form" class="auth-form">
          <h2>Two-Factor Verification</h2>
          <p class="form-desc" id="signin-otp-desc">Please enter the 6-digit verification code sent to your email.</p>
          
          <div class="form-group">
            <label for="signin-otp-code">Verification Code</label>
            <input type="text" id="signin-otp-code" class="form-input" placeholder="123456" required pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" />
          </div>

          <div class="form-error" id="signin-otp-error"></div>
          <div class="form-success" id="signin-otp-success"></div>

          <button type="submit" class="btn btn-primary btn-block btn-lg" id="signin-otp-submit-btn">Verify Code</button>
          
          <div style="margin-top: 15px; display: flex; justify-content: space-between; font-size: 13px;">
            <a href="#" id="signin-otp-resend-btn" style="color: var(--accent-color); text-decoration: none;">Resend Code</a>
            <a href="#" id="signin-otp-back-btn" style="color: var(--text-secondary); text-decoration: none;">Back to Sign In</a>
          </div>
        </form>

        <form id="signup-otp-form" class="auth-form">
          <h2>Verify Your Email</h2>
          <p class="form-desc" id="signup-otp-desc">Please enter the 6-digit verification code sent to your email.</p>
          
          <div class="form-group">
            <label for="signup-otp-code">Verification Code</label>
            <input type="text" id="signup-otp-code" class="form-input" placeholder="123456" required pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" />
          </div>

          <div class="form-error" id="signup-otp-error"></div>
          <div class="form-success" id="signup-otp-success"></div>

          <button type="submit" class="btn btn-success btn-block btn-lg" id="signup-otp-submit-btn">Verify & Create Account</button>
          
          <div style="margin-top: 15px; display: flex; justify-content: space-between; font-size: 13px;">
            <a href="#" id="signup-otp-resend-btn" style="color: var(--accent-color); text-decoration: none;">Resend Code</a>
            <a href="#" id="signup-otp-back-btn" style="color: var(--text-secondary); text-decoration: none;">Back to Sign Up</a>
          </div>
        </form>

        <form id="reset-otp-form" class="auth-form">
          <h2>Reset Password</h2>
          <p class="form-desc" id="reset-otp-desc">Enter the 6-digit code sent to your email to reset your password.</p>
          
          <div class="form-group">
            <label for="reset-otp-code">Verification Code</label>
            <input type="text" id="reset-otp-code" class="form-input" placeholder="123456" required pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" />
          </div>

          <div class="form-error" id="reset-otp-error"></div>
          <div class="form-success" id="reset-otp-success"></div>

          <button type="submit" class="btn btn-primary btn-block btn-lg" id="reset-otp-submit-btn">Verify & Reset</button>
          
          <div style="margin-top: 15px; display: flex; justify-content: space-between; font-size: 13px;">
            <a href="#" id="reset-otp-resend-btn" style="color: var(--accent-color); text-decoration: none;">Resend Code</a>
            <a href="#" id="reset-otp-back-btn" style="color: var(--text-secondary); text-decoration: none;">Back to Sign In</a>
          </div>
        </form>
      </div>
    </div>
  `;

  appContainer.appendChild(section);

  const tabSignin = section.querySelector('#tab-signin-btn');
  const tabSignup = section.querySelector('#tab-signup-btn');
  const signinForm = section.querySelector('#signin-form');
  const signupForm = section.querySelector('#signup-form');
  const signinOtpForm = section.querySelector('#signin-otp-form');
  const signupOtpForm = section.querySelector('#signup-otp-form');
  const resetOtpForm = section.querySelector('#reset-otp-form');
  const authTabs = section.querySelector('.auth-tabs');

  const signinError = section.querySelector('#signin-error');
  const signinSuccess = section.querySelector('#signin-success');
  const signupError = section.querySelector('#signup-error');
  const signupSuccess = section.querySelector('#signup-success');
  const signinOtpError = section.querySelector('#signin-otp-error');
  const signinOtpSuccess = section.querySelector('#signin-otp-success');
  const signupOtpError = section.querySelector('#signup-otp-error');
  const signupOtpSuccess = section.querySelector('#signup-otp-success');
  const resetOtpError = section.querySelector('#reset-otp-error');
  const resetOtpSuccess = section.querySelector('#reset-otp-success');

  const signinOtpCodeInput = section.querySelector('#signin-otp-code');
  const signinOtpResendBtn = section.querySelector('#signin-otp-resend-btn');
  const signinOtpBackBtn = section.querySelector('#signin-otp-back-btn');
  const forgotPasswordBtn = section.querySelector('#forgot-password-btn');

  const signupOtpCodeInput = section.querySelector('#signup-otp-code');
  const signupOtpResendBtn = section.querySelector('#signup-otp-resend-btn');
  const signupOtpBackBtn = section.querySelector('#signup-otp-back-btn');

  const resetOtpCodeInput = section.querySelector('#reset-otp-code');
  const resetOtpResendBtn = section.querySelector('#reset-otp-resend-btn');
  const resetOtpBackBtn = section.querySelector('#reset-otp-back-btn');

  let pendingSigninOtpEmail = safeSessionStorage.getItem('sb_auth_pending_email') || '';
  let pendingSigninOtpUsername = safeSessionStorage.getItem('sb_auth_pending_username') || '';
  
  let pendingSignupData = null;
  const savedSignupData = safeSessionStorage.getItem('sb_auth_pending_signup_data');
  if (savedSignupData) {
    try {
      pendingSignupData = JSON.parse(savedSignupData);
    } catch (e) {
      console.error('[Auth UI] Failed to parse pending signup data');
    }
  }

  // Restore OTP form state if pending
  const authPending = safeSessionStorage.getItem('sb_auth_pending');
  console.log('[Auth UI] Checking pending state:', authPending, 'Email:', pendingSigninOtpEmail);
  if (authPending === 'signin' && pendingSigninOtpEmail) {
    console.log('[Auth UI] Restoring Sign-in OTP form');
    authTabs.classList.add('hidden');
    signinForm.classList.remove('active-form');
    signinOtpForm.classList.add('active-form');

    const emailParts = pendingSigninOtpEmail.split('@');
    let maskedEmail = emailParts[0];
    if (maskedEmail.length > 2) {
      maskedEmail = maskedEmail[0] + '*'.repeat(maskedEmail.length - 2) + maskedEmail[maskedEmail.length - 1];
    } else {
      maskedEmail = '*'.repeat(maskedEmail.length);
    }
    section.querySelector('#signin-otp-desc').innerText = `Please enter the 6-digit verification code sent to ${maskedEmail}@${emailParts[1]}.`;
  } else if (authPending === 'signup' && pendingSignupData) {
    authTabs.classList.add('hidden');
    signupForm.classList.remove('active-form');
    signupOtpForm.classList.add('active-form');

    const emailParts = pendingSignupData.email.split('@');
    let maskedEmail = emailParts[0];
    if (maskedEmail.length > 2) {
      maskedEmail = maskedEmail[0] + '*'.repeat(maskedEmail.length - 2) + maskedEmail[maskedEmail.length - 1];
    } else {
      maskedEmail = '*'.repeat(maskedEmail.length);
    }
    section.querySelector('#signup-otp-desc').innerText = `Please enter the 6-digit verification code sent to ${maskedEmail}@${emailParts[1]}.`;
  }

  tabSignin.addEventListener('click', () => {
    if (safeSessionStorage.getItem('sb_auth_pending')) {
      console.warn('[Auth UI] Cannot switch tabs while OTP is pending');
      return;
    }
    tabSignin.classList.add('active');
    tabSignup.classList.remove('active');
    signinForm.classList.add('active-form');
    signupForm.classList.remove('active-form');
    signinOtpForm.classList.remove('active-form');
    signupOtpForm.classList.remove('active-form');
  });

  tabSignup.addEventListener('click', () => {
    if (safeSessionStorage.getItem('sb_auth_pending')) {
      console.warn('[Auth UI] Cannot switch tabs while OTP is pending');
      return;
    }
    const config = db.getOwnerConfig();
    if (!config.featureFlags.userSignups) {
      alert("Sign ups are currently disabled by administrators.");
      return;
    }

    tabSignup.classList.add('active');
    tabSignin.classList.remove('active');
    signupForm.classList.add('active-form');
    signinForm.classList.remove('active-form');
    signinOtpForm.classList.remove('active-form');
    signupOtpForm.classList.remove('active-form');
  });

  // ============ SIGN IN FLOW ============
  signinForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    signinError.innerText = '';
    signinSuccess.innerText = '';
    
    const email = section.querySelector('#signin-email').value.trim();
    safeSessionStorage.setItem('sb_auth_pending', 'signin');
    safeSessionStorage.setItem('sb_auth_pending_email', email);
    const password = section.querySelector('#signin-password').value;

    console.log('[Auth UI] Sign-in attempt');

    const emailCheck = validateEmail(email);
    if (!emailCheck.valid) {
      console.warn('[Auth UI] Email validation failed');
      signinError.innerText = emailCheck.error;
      return;
    }

    const passCheck = validatePassword(password);
    if (!passCheck.valid) {
      console.warn('[Auth UI] Password validation failed:', passCheck.error);
      signinError.innerText = passCheck.error;
      return;
    }

    const rateCheck = checkLoginRateLimit(email);
    if (!rateCheck.allowed) {
      console.warn('[Auth UI] Rate limit exceeded for sign-in attempt');
      signinError.innerText = rateCheck.error;
      return;
    }

    // Allow banned users to login so they can see their ban reason
    /* 
    if (db.isBanned(email)) {
      const banInfo = db.getBanInfo(email);
      console.warn('[Auth UI] Attempted login by suspended account');
      signinError.innerText = banInfo
        ? `Account suspended. Reason: ${banInfo.reason}`
        : 'Account has been suspended.';
      return;
    }
    */

    signinForm.querySelector('button[type="submit"]').disabled = true;
    console.log('[Auth UI] Calling db.signIn()');
    
    const result = await db.signIn(email, password);
    console.log('[Auth UI] db.signIn() returned:', result);

    if (result.error) {
      console.error('[Auth UI] Sign-in error:', result.error);
      recordFailedLogin(email);
      signinError.innerText = result.error;
      signinForm.querySelector('button[type="submit"]').disabled = false;
      safeSessionStorage.removeItem('sb_auth_pending');
      return;
    }

    if (result.requireOTP) {
      console.log('[Auth UI] OTP required, transitioning to OTP form');
      pendingSigninOtpEmail = result.email;
      pendingSigninOtpUsername = result.username;
      
      // Persist state for potential rerenders
      safeSessionStorage.setItem('sb_auth_pending', 'signin');
      safeSessionStorage.setItem('sb_auth_pending_email', result.email);
      safeSessionStorage.setItem('sb_auth_pending_username', result.username);

      signinForm.querySelector('button[type="submit"]').disabled = false;

      // Transition to OTP verification form
      authTabs.classList.add('hidden');
      signinForm.classList.remove('active-form');
      signinOtpForm.classList.add('active-form');

      // Mask email for privacy
      const emailParts = pendingSigninOtpEmail.split('@');
      let maskedEmail = emailParts[0];
      if (maskedEmail.length > 2) {
        maskedEmail = maskedEmail[0] + '*'.repeat(maskedEmail.length - 2) + maskedEmail[maskedEmail.length - 1];
      } else {
        maskedEmail = '*'.repeat(maskedEmail.length);
      }
      section.querySelector('#signin-otp-desc').innerText = result.message || `Please enter the 6-digit verification code sent to ${maskedEmail}@${emailParts[1]}.`;

      signinOtpCodeInput.value = '';
      signinOtpCodeInput.focus();
      return;
    }

    console.log('[Auth UI] Sign-in successful, clearing login attempts');
    clearLoginAttempts(email);
    safeSessionStorage.removeItem('sb_auth_pending');
    safeSessionStorage.removeItem('sb_auth_pending_email');
    safeSessionStorage.removeItem('sb_auth_pending_username');
    signinSuccess.innerText = 'Signed in successfully! Redirecting...';

    setTimeout(() => {
      window.dispatchEvent(new Event('auth-change'));
      navigate('home');
    }, 1000);
  });

  // ============ SIGN UP FLOW ============
  signupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    signupError.innerText = '';
    signupSuccess.innerText = '';

    const usernameRaw = section.querySelector('#signup-username').value;
    const emailRaw = section.querySelector('#signup-email').value;
    
    safeSessionStorage.setItem('sb_auth_pending', 'signup');
    safeSessionStorage.setItem('sb_auth_pending_email', emailRaw);
    safeSessionStorage.setItem('sb_auth_pending_username', usernameRaw);
    const password = section.querySelector('#signup-password').value;
    const confirmPassword = section.querySelector('#signup-confirm-password').value;

    console.log('[Auth UI] Sign-up attempt with username:', usernameRaw);

    const userCheck = validateUsername(usernameRaw);
    if (!userCheck.valid) {
      console.warn('[Auth UI] Username validation failed:', userCheck.error);
      signupError.innerText = userCheck.error;
      return;
    }

    const emailCheck = validateEmail(emailRaw);
    if (!emailCheck.valid) {
      console.warn('[Auth UI] Email validation failed');
      signupError.innerText = emailCheck.error;
      return;
    }

    const passCheck = validatePassword(password);
    if (!passCheck.valid) {
      console.warn('[Auth UI] Password validation failed:', passCheck.error);
      signupError.innerText = passCheck.error;
      return;
    }

    if (password !== confirmPassword) {
      console.warn('[Auth UI] Password mismatch');
      signupError.innerText = 'Passwords do not match.';
      return;
    }

    if (containsMaliciousInput(confirmPassword)) {
      console.warn('[Auth UI] Malicious input detected in password confirmation');
      signupError.innerText = 'Input contains disallowed characters or patterns.';
      return;
    }

    if (db.getUser(userCheck.value)) {
      console.warn('[Auth UI] Username already taken:', userCheck.value);
      signupError.innerText = 'Username is already taken.';
      return;
    }

    // Store signup data for verification after the account is created.
    pendingSignupData = {
      username: userCheck.value,
      email: emailCheck.value,
      password
    };

    signupForm.querySelector('button[type="submit"]').disabled = true;

    console.log('[Auth UI] Creating account before sending signup OTP');
    const signupResult = await db.signUp(pendingSignupData);
    console.log('[Auth UI] signUp result:', signupResult);

    if (signupResult.error) {
      console.error('[Auth UI] Account creation failed:', signupResult.error);
      signupError.innerText = signupResult.error;
      signupForm.querySelector('button[type="submit"]').disabled = false;
      pendingSignupData = null;
      safeSessionStorage.removeItem('sb_auth_pending');
      safeSessionStorage.removeItem('sb_auth_pending_signup_data');
      return;
    }

    // Persist signup data for rerenders
    safeSessionStorage.setItem('sb_auth_pending', 'signup');
    safeSessionStorage.setItem('sb_auth_pending_signup_data', JSON.stringify(pendingSignupData));

    // Transition to OTP verification form
    authTabs.classList.add('hidden');
    signupForm.classList.remove('active-form');
    signupOtpForm.classList.add('active-form');

    // Mask email for privacy
    const emailParts = emailCheck.value.split('@');
    let maskedEmail = emailParts[0];
    if (maskedEmail.length > 2) {
      maskedEmail = maskedEmail[0] + '*'.repeat(maskedEmail.length - 2) + maskedEmail[maskedEmail.length - 1];
    } else {
      maskedEmail = '*'.repeat(maskedEmail.length);
    }
    section.querySelector('#signup-otp-desc').innerText = `Please enter the 6-digit verification code sent to ${maskedEmail}@${emailParts[1]}.`;

    signupOtpCodeInput.value = '';
    signupOtpCodeInput.focus();
    signupForm.querySelector('button[type="submit"]').disabled = false;
  });

  // ============ SIGN IN OTP VERIFICATION ============
  signinOtpForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    signinOtpError.innerText = '';
    signinOtpSuccess.innerText = '';

    const code = signinOtpCodeInput.value.trim();
    if (!/^[0-9]{6}$/.test(code)) {
      console.warn('[Auth UI] Invalid OTP code format');
      signinOtpError.innerText = 'Please enter a valid 6-digit code.';
      return;
    }

    const submitBtn = section.querySelector('#signin-otp-submit-btn');
    submitBtn.disabled = true;

    console.log('[Auth UI] Verifying login OTP');
    const result = await db.verifyLoginOTP(pendingSigninOtpEmail, code, pendingSigninOtpUsername);
    console.log('[Auth UI] verifyLoginOTP result:', result);
    
    if (result.error) {
      console.error('[Auth UI] OTP verification failed:', result.error);
      signinOtpError.innerText = result.error;
      submitBtn.disabled = false;
      return;
    }

    console.log('[Auth UI] OTP verified successfully');
    clearLoginAttempts(pendingSigninOtpUsername);
    signinOtpSuccess.innerText = 'Verification successful! Logging you in...';
    await db.refreshCurrentUser();
    safeSessionStorage.removeItem('sb_auth_pending');
    safeSessionStorage.removeItem('sb_auth_pending_email');
    safeSessionStorage.removeItem('sb_auth_pending_username');
    window.dispatchEvent(new Event('auth-change'));
    navigate('home');
  });

  signinOtpResendBtn.addEventListener('click', async (e) => {
    e.preventDefault();
    signinOtpError.innerText = '';
    signinOtpSuccess.innerText = 'Sending new verification code...';
    signinOtpResendBtn.style.pointerEvents = 'none';
    signinOtpResendBtn.style.opacity = '0.5';

    console.log('[Auth UI] Resending login OTP');
    const result = await db.resendLoginOTP(pendingSigninOtpEmail);
    console.log('[Auth UI] resendLoginOTP result:', result);
    
    if (result.error) {
      console.error('[Auth UI] Resend failed:', result.error);
      signinOtpError.innerText = result.error;
      signinOtpSuccess.innerText = '';
    } else {
      signinOtpSuccess.innerText = 'A new code has been sent to your email!';
    }

    setTimeout(() => {
      signinOtpResendBtn.style.pointerEvents = 'auto';
      signinOtpResendBtn.style.opacity = '1';
      if (!signinOtpError.innerText) signinOtpSuccess.innerText = '';
    }, 5000);
  });

  signinOtpBackBtn.addEventListener('click', (e) => {
    e.preventDefault();
    console.log('[Auth UI] Returning to sign-in form');
    pendingSigninOtpEmail = '';
    pendingSigninOtpUsername = '';
    signinOtpError.innerText = '';
    signinOtpSuccess.innerText = '';
    signinOtpCodeInput.value = '';
    safeSessionStorage.removeItem('sb_auth_pending');
    safeSessionStorage.removeItem('sb_auth_pending_email');
    safeSessionStorage.removeItem('sb_auth_pending_username');

    authTabs.classList.remove('hidden');
    signinOtpForm.classList.remove('active-form');
    signinForm.classList.add('active-form');
  });

  // ============ SIGN UP OTP VERIFICATION ============
  signupOtpForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    signupOtpError.innerText = '';
    signupOtpSuccess.innerText = '';

    const code = signupOtpCodeInput.value.trim();
    if (!/^[0-9]{6}$/.test(code)) {
      console.warn('[Auth UI] Invalid OTP code format');
      signupOtpError.innerText = 'Please enter a valid 6-digit code.';
      return;
    }

    if (!pendingSignupData) {
      console.warn('[Auth UI] Signup session expired');
      signupOtpError.innerText = 'Session expired. Please try again.';
      return;
    }

    const submitBtn = section.querySelector('#signup-otp-submit-btn');
    submitBtn.disabled = true;

    console.log('[Auth UI] Verifying signup OTP');
    const result = await db.verifySignupOTP(pendingSignupData.email, code);
    console.log('[Auth UI] verifySignupOTP result:', result);
    
    if (result.error) {
      console.error('[Auth UI] Signup OTP verification failed:', result.error);
      signupOtpError.innerText = result.error;
      submitBtn.disabled = false;
      return;
    }

    console.log('[Auth UI] Account verified successfully');
    signupOtpSuccess.innerText = 'Account verified successfully! Signing you in...';
    pendingSignupData = null;
    await db.refreshCurrentUser();
    safeSessionStorage.removeItem('sb_auth_pending');
    safeSessionStorage.removeItem('sb_auth_pending_signup_data');
    window.dispatchEvent(new Event('auth-change'));
    navigate('home');
  });

  signupOtpResendBtn.addEventListener('click', async (e) => {
    e.preventDefault();
    signupOtpError.innerText = '';
    signupOtpSuccess.innerText = 'Sending new verification code...';
    signupOtpResendBtn.style.pointerEvents = 'none';
    signupOtpResendBtn.style.opacity = '0.5';

    if (!pendingSignupData) {
      console.warn('[Auth UI] Signup session expired on resend');
      signupOtpError.innerText = 'Session expired. Please try again.';
      signupOtpSuccess.innerText = '';
      signupOtpResendBtn.style.pointerEvents = 'auto';
      signupOtpResendBtn.style.opacity = '1';
      return;
    }

    await new Promise(resolve => setTimeout(resolve, 1100));
    console.log('[Auth UI] Resending signup OTP');
    const result = await db.resendSignupOTP(pendingSignupData.email);
    console.log('[Auth UI] resendSignupOTP result:', result);
    
    if (result.error) {
      console.error('[Auth UI] Resend failed:', result.error);
      signupOtpError.innerText = result.error;
      signupOtpSuccess.innerText = '';
    } else {
      signupOtpSuccess.innerText = 'A new code has been sent to your email!';
    }

    setTimeout(() => {
      signupOtpResendBtn.style.pointerEvents = 'auto';
      signupOtpResendBtn.style.opacity = '1';
      if (!signupOtpError.innerText) signupOtpSuccess.innerText = '';
    }, 5000);
  });

  signupOtpBackBtn.addEventListener('click', (e) => {
    e.preventDefault();
    console.log('[Auth UI] Returning to sign-up form');
    pendingSignupData = null;
    safeSessionStorage.removeItem('sb_auth_pending');
    safeSessionStorage.removeItem('sb_auth_pending_signup_data');
    signupOtpError.innerText = '';
    signupOtpSuccess.innerText = '';
    signupOtpCodeInput.value = '';

    authTabs.classList.remove('hidden');
    signupOtpForm.classList.remove('active-form');
    signupForm.classList.add('active-form');
  });

  forgotPasswordBtn?.addEventListener('click', async () => {
    signinError.innerText = '';
    signinSuccess.innerText = '';
    const email = section.querySelector('#signin-email').value.trim() || await showPrompt('Reset Password', 'Enter your account email:', { placeholder: 'Email address' });
    const emailCheck = validateEmail(email || '');
    if (!emailCheck.valid) {
      signinError.innerText = emailCheck.error;
      return;
    }

    forgotPasswordBtn.disabled = true;
    const result = await db.sendPasswordReset(emailCheck.value);
    forgotPasswordBtn.disabled = false;

    if (result.error) {
      signinError.innerText = result.error;
      return;
    }

    // Switch to Reset OTP form
    authTabs.classList.add('hidden');
    signinForm.classList.remove('active-form');
    resetOtpForm.classList.add('active-form');
    section.querySelector('#reset-otp-desc').innerText = `Enter the 6-digit code sent to ${emailCheck.value}`;
    safeSessionStorage.setItem('sb_auth_pending_reset_email', emailCheck.value);
  });

  resetOtpForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    resetOtpError.innerText = '';
    resetOtpSuccess.innerText = '';
    const email = safeSessionStorage.getItem('sb_auth_pending_reset_email');
    const code = resetOtpCodeInput.value.trim();

    if (!email) {
      resetOtpError.innerText = 'Session expired. Please request a new code.';
      return;
    }

    const submitBtn = section.querySelector('#reset-otp-submit-btn');
    submitBtn.disabled = true;
    const result = await db.verifyResetCode(email, code);
    submitBtn.disabled = false;

    if (result.error) {
      resetOtpError.innerText = result.error;
      return;
    }

    safeSessionStorage.removeItem('sb_auth_pending_reset_email');
    navigate('reset-password');
  });

  resetOtpResendBtn?.addEventListener('click', async (e) => {
    e.preventDefault();
    const email = safeSessionStorage.getItem('sb_auth_pending_reset_email');
    if (!email) return;
    
    resetOtpResendBtn.innerText = 'Sending...';
    const result = await db.sendPasswordReset(email);
    resetOtpResendBtn.innerText = 'Resend Code';

    if (result.error) {
      resetOtpError.innerText = result.error;
    } else {
      resetOtpSuccess.innerText = 'New code sent!';
    }
  });

  resetOtpBackBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    safeSessionStorage.removeItem('sb_auth_pending_reset_email');
    resetOtpError.innerText = '';
    resetOtpSuccess.innerText = '';
    resetOtpCodeInput.value = '';

    authTabs.classList.remove('hidden');
    resetOtpForm.classList.remove('active-form');
    signinForm.classList.add('active-form');
  });
}
