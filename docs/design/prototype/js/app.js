/* ==========================================================================
   Ibismuh Studio — Shared app behavior
   ========================================================================== */

const App = {
  toggleNav() {
    const app = document.querySelector('.app');
    if (!app) return;
    app.classList.toggle('nav-collapsed');
  },

  navigate(href) {
    window.location.href = href;
  },

  toast(message, kind) {
    kind = kind || 'neutral';
    const el = document.createElement('div');
    el.className = `toast toast--${kind}`;
    // WP6 a11y — toasts are announced by assistive technology: role="status"
    // implies aria-live="polite" and role="atomic" on insertion.
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    // Safe rendering — build DOM nodes, never interpolate message into innerHTML
    const iconEl = document.createElement('span');
    iconEl.className = 'toast__icon';
    iconEl.innerHTML = lucide(kind === 'success' ? 'check' : kind === 'error' ? 'alert-triangle' : 'info', 16);
    const textEl = document.createElement('span');
    textEl.textContent = message; // textContent — always safe
    el.appendChild(iconEl);
    el.appendChild(textEl);
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('is-visible'));
    setTimeout(() => {
      el.classList.remove('is-visible');
      setTimeout(() => el.remove(), 200);
    }, 2400);
  }
};

// Common keyboard shortcuts
document.addEventListener('keydown', (e) => {
  // ⌘K / Ctrl+K → focus search (if present)
  if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
    e.preventDefault();
    const s = document.querySelector('.header__search input');
    if (s) s.focus();
  }
});

// Safe HTML escaping for user-controlled values in template literals
function esc(s) {
  if (s == null) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
globalThis.esc = esc;

// Export to global scope for use by other scripts loaded after this one
globalThis.App = App;
