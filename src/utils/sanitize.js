export function escapeHtml(value) {
  const text = value == null ? '' : String(value);
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

export function safeUrl(value, fallback = '') {
  if (!value) return fallback;
  try {
    const url = new URL(String(value), window.location.href);
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      return url.toString();
    }
  } catch {
    return fallback;
  }
  return fallback;
}
