import { $, $$, escapeHtml } from './utils.js';

export function toast(message) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 2200);
}

export function openModal(html) {
  closeModal();
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.id = 'modal';
  backdrop.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(backdrop);
  $$('[data-close]', backdrop).forEach((btn) => btn.addEventListener('click', closeModal));
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) closeModal();
  });
  document.addEventListener('keydown', escClose);
}

function escClose(event) {
  if (event.key === 'Escape') closeModal();
}

export function closeModal() {
  $('#modal')?.remove();
  document.removeEventListener('keydown', escClose);
}

export function confirmModal({ title, message, confirmLabel = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    openModal(`
      <h3>${escapeHtml(title)}</h3>
      <p style="color:var(--muted);line-height:1.5">${escapeHtml(message)}</p>
      <div class="toolbar" style="margin-top:16px">
        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="confirmOk">${escapeHtml(confirmLabel)}</button>
        <button class="btn" data-close id="confirmCancel">Cancel</button>
      </div>
    `);
    $('#confirmOk').onclick = () => { closeModal(); resolve(true); };
    $('#confirmCancel').onclick = () => { closeModal(); resolve(false); };
  });
}
