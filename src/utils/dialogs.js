import { escapeHtml } from './sanitize.js';

function ensureDialogHost() {
  let host = document.getElementById('app-dialog-host');
  if (!host) {
    host = document.createElement('div');
    host.id = 'app-dialog-host';
    document.body.appendChild(host);
  }
  return host;
}

function buildDialog(title, message, options = {}) {
  const host = ensureDialogHost();
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay app-dialog-overlay';

  const buttons = options.buttons || [];
  const inputMarkup = options.placeholder
    ? `<input type="text" class="form-input app-dialog-input" placeholder="${escapeHtml(options.placeholder)}" value="${escapeHtml(options.defaultValue || '')}" />`
    : '';

  overlay.innerHTML = `
    <div class="modal-content glass-panel app-dialog-card">
      <div class="modal-header">
        <h2>${escapeHtml(title)}</h2>
        <button class="close-modal-btn" type="button" aria-label="Close dialog">&times;</button>
      </div>
      <div class="modal-body">
        <p class="app-dialog-message">${escapeHtml(message)}</p>
        ${inputMarkup}
        <div class="app-dialog-actions">
          ${buttons.map((btn, index) => `<button type="button" class="btn ${btn.className || 'btn-secondary'}" data-dialog-action="${index}">${escapeHtml(btn.label)}</button>`).join('')}
        </div>
      </div>
    </div>
  `;

  host.appendChild(overlay);
  return { host, overlay };
}

function closeDialog(overlay) {
  overlay?.remove();
}

export function showAlert(title, message) {
  return new Promise(resolve => {
    const { overlay } = buildDialog(title, message, {
      buttons: [{ label: 'OK', className: 'btn-primary' }]
    });

    const finish = () => {
      closeDialog(overlay);
      resolve();
    };

    overlay.querySelector('.close-modal-btn').addEventListener('click', finish);
    overlay.querySelector('[data-dialog-action="0"]').addEventListener('click', finish);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) finish();
    });
  });
}

export function showConfirm(title, message, confirmLabel = 'Confirm') {
  return new Promise(resolve => {
    const { overlay } = buildDialog(title, message, {
      buttons: [
        { label: 'Cancel', className: 'btn-secondary' },
        { label: confirmLabel, className: 'btn-danger' }
      ]
    });

    const finish = (result) => {
      closeDialog(overlay);
      resolve(result);
    };

    overlay.querySelector('.close-modal-btn').addEventListener('click', () => finish(false));
    overlay.querySelector('[data-dialog-action="0"]').addEventListener('click', () => finish(false));
    overlay.querySelector('[data-dialog-action="1"]').addEventListener('click', () => finish(true));
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) finish(false);
    });
  });
}

export function showPrompt(title, message, options = {}) {
  return new Promise(resolve => {
    const { overlay } = buildDialog(title, message, {
      placeholder: options.placeholder || '',
      defaultValue: options.defaultValue || '',
      buttons: [
        { label: 'Cancel', className: 'btn-secondary' },
        { label: options.confirmLabel || 'OK', className: 'btn-primary' }
      ]
    });

    const input = overlay.querySelector('.app-dialog-input');

    const finish = (result) => {
      closeDialog(overlay);
      resolve(result);
    };

    const confirmInput = () => finish(input.value);

    overlay.querySelector('.close-modal-btn').addEventListener('click', () => finish(null));
    overlay.querySelector('[data-dialog-action="0"]').addEventListener('click', () => finish(null));
    overlay.querySelector('[data-dialog-action="1"]').addEventListener('click', confirmInput);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) finish(null);
    });
    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') confirmInput();
      if (e.key === 'Escape') finish(null);
    });
    queueMicrotask(() => input?.focus());
  });
}
