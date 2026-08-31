const SQL_INJECTION_PATTERNS = [
  /(\b)(union\s+select|select\s+.+\s+from|insert\s+into|delete\s+from|drop\s+table|update\s+.+\s+set|or\s+1\s*=\s*1|and\s+1\s*=\s*1|--|\/\*|\*\/|;\s*drop|;\s*delete|xp_)(\b)/i,
  /['";`\\]/,
];

const XSS_PATTERNS = [
  /<script\b/i,
  /javascript\s*:/i,
  /on\w+\s*=/i,
  /<iframe\b/i,
  /<object\b/i,
  /<embed\b/i,
];

export function containsMaliciousInput(value) {
  if (!value || typeof value !== 'string') return false;
  const normalized = value.trim();
  return SQL_INJECTION_PATTERNS.some(p => p.test(normalized)) ||
    XSS_PATTERNS.some(p => p.test(normalized));
}

export function sanitizeAuthInput(value, maxLength = 128) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

export function validateUsername(username) {
  const clean = sanitizeAuthInput(username, 15);
  if (!/^[a-zA-Z0-9_]{3,15}$/.test(clean)) {
    return { valid: false, value: clean, error: 'Username must be 3-15 characters: letters, numbers, and underscores only.' };
  }
  if (containsMaliciousInput(clean)) {
    return { valid: false, value: clean, error: 'Username contains invalid or disallowed characters.' };
  }
  return { valid: true, value: clean, error: null };
}

export function validateEmail(email) {
  const clean = sanitizeAuthInput(email, 254).toLowerCase();
  const emailRegex = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
  if (!emailRegex.test(clean)) {
    return { valid: false, value: clean, error: 'Please enter a valid email address.' };
  }
  if (containsMaliciousInput(clean)) {
    return { valid: false, value: clean, error: 'Email contains invalid or disallowed characters.' };
  }
  return { valid: true, value: clean, error: null };
}

export function validatePassword(password) {
  if (typeof password !== 'string') {
    return { valid: false, error: 'Password is required.' };
  }
  if (password.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters.' };
  }
  if (password.length > 128) {
    return { valid: false, error: 'Password is too long.' };
  }
  if (containsMaliciousInput(password)) {
    return { valid: false, error: 'Password contains disallowed characters or patterns.' };
  }
  return { valid: true, error: null };
}

export function validateLoginCredentials(username, password) {
  const userCheck = validateUsername(username);
  if (!userCheck.valid) return userCheck;

  if (!password || typeof password !== 'string' || password.length < 1 || password.length > 128) {
    return { valid: false, value: userCheck.value, error: 'Invalid password.' };
  }

  return { valid: true, value: userCheck.value, error: null };
}

const LOGIN_ATTEMPT_KEY = 'sb_login_attempts';
const MAX_ATTEMPTS = 8;
const LOCKOUT_MS = 15 * 60 * 1000;

export function checkLoginRateLimit(identifier) {
  const key = identifier.toLowerCase();
  const attempts = JSON.parse(localStorage.getItem(LOGIN_ATTEMPT_KEY) || '{}');
  const record = attempts[key];

  if (record && record.lockedUntil && Date.now() < record.lockedUntil) {
    const mins = Math.ceil((record.lockedUntil - Date.now()) / 60000);
    return { allowed: false, error: `Too many failed attempts. Try again in ${mins} minute${mins === 1 ? '' : 's'}.` };
  }

  return { allowed: true, error: null };
}

export function recordFailedLogin(identifier) {
  const key = identifier.toLowerCase();
  const attempts = JSON.parse(localStorage.getItem(LOGIN_ATTEMPT_KEY) || '{}');
  const record = attempts[key] || { count: 0, lockedUntil: null };

  if (record.lockedUntil && Date.now() >= record.lockedUntil) {
    record.count = 0;
    record.lockedUntil = null;
  }

  record.count += 1;
  if (record.count >= MAX_ATTEMPTS) {
    record.lockedUntil = Date.now() + LOCKOUT_MS;
    record.count = 0;
  }

  attempts[key] = record;
  localStorage.setItem(LOGIN_ATTEMPT_KEY, JSON.stringify(attempts));
}

export function clearLoginAttempts(identifier) {
  const key = identifier.toLowerCase();
  const attempts = JSON.parse(localStorage.getItem(LOGIN_ATTEMPT_KEY) || '{}');
  delete attempts[key];
  localStorage.setItem(LOGIN_ATTEMPT_KEY, JSON.stringify(attempts));
}
