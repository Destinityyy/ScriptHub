export const APP_NAME = 'Nova Auth';
export const APP_ORIGIN = 'https://scripthub.online';
export const APP_BASE_PATH = '/novaauth';
export const APP_URL = `${APP_ORIGIN}${APP_BASE_PATH}`;
export const API_BASE_PATH = `${APP_BASE_PATH}/api/v1`;
export const LOADER_BASE_PATH = `${APP_BASE_PATH}/loader`;
export const SUPABASE_FUNCTIONS_ORIGIN = 'https://jpyqxpvdssamiizfxmzn.supabase.co/functions/v1';
export const ADMIN_BASE_PATH = `${APP_BASE_PATH}/admin`;

export function appPath(path = '') {
  const normalized = String(path || '').replace(/^\/+/, '');
  return normalized ? `${APP_BASE_PATH}/${normalized}` : APP_BASE_PATH;
}

export function appUrl(path = '') {
  const origin = typeof window === 'undefined' ? APP_ORIGIN : window.location.origin;
  return `${origin}${appPath(path)}`;
}

export function apiPath(path = '') {
  const normalized = String(path || '').replace(/^\/+/, '');
  return normalized ? `${API_BASE_PATH}/${normalized}` : API_BASE_PATH;
}

export function loaderUrl(loaderId) {
  return `${typeof window === 'undefined' ? APP_ORIGIN : window.location.origin}${LOADER_BASE_PATH}/${encodeURIComponent(loaderId)}.lua`;
}
