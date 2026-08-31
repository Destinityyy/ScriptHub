// Safe localStorage/sessionStorage wrapper with in-memory fallback for environments
// where third-party storage is blocked (e.g. embedded iframes, strict browser settings).

let isStorageAvailable = false;
try {
  const testKey = '__sb_storage_test__';
  window.localStorage.setItem(testKey, testKey);
  window.localStorage.removeItem(testKey);
  isStorageAvailable = true;
} catch (e) {
  isStorageAvailable = false;
}

let isSessionStorageAvailable = false;
try {
  const testKey = '__sb_session_test__';
  window.sessionStorage.setItem(testKey, testKey);
  window.sessionStorage.removeItem(testKey);
  isSessionStorageAvailable = true;
} catch (e) {
  isSessionStorageAvailable = false;
}

const memoryStore = {};
const sessionMemoryStore = {};

export const safeSessionStorage = {
  getItem(key) {
    if (isSessionStorageAvailable) {
      try { return window.sessionStorage.getItem(key); } catch (e) { /* fallback */ }
    }
    return sessionMemoryStore[key] ?? null;
  },
  setItem(key, value) {
    if (isSessionStorageAvailable) {
      try { window.sessionStorage.setItem(key, value); return; } catch (e) { /* fallback */ }
    }
    sessionMemoryStore[key] = String(value);
  },
  removeItem(key) {
    if (isSessionStorageAvailable) {
      try { window.sessionStorage.removeItem(key); return; } catch (e) { /* fallback */ }
    }
    delete sessionMemoryStore[key];
  }
};

export const safeStorage = {
  getItem(key) {
    if (isStorageAvailable) {
      try {
        return window.localStorage.getItem(key);
      } catch (e) {
        // Fallback to memory
      }
    }
    return memoryStore[key] || null;
  },
  setItem(key, value) {
    if (isStorageAvailable) {
      try {
        window.localStorage.setItem(key, value);
        return;
      } catch (e) {
        // Fallback to memory
      }
    }
    memoryStore[key] = String(value);
  },
  removeItem(key) {
    if (isStorageAvailable) {
      try {
        window.localStorage.removeItem(key);
        return;
      } catch (e) {
        // Fallback to memory
      }
    }
    delete memoryStore[key];
  }
};
