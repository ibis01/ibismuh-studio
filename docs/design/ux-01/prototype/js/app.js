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
    el.innerHTML = `<span class="toast__icon">${lucide(kind === 'success' ? 'check' : kind === 'error' ? 'alert-triangle' : 'info', 16)}</span><span>${message}</span>`;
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

// Export to global scope for use by other scripts loaded after this one
globalThis.App = App;
