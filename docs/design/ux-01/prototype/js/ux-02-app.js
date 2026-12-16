/* ==========================================================================
   Ibismuh Studio — UX-02 page behavior
   Companion to ux-02-state.js. Provides:
   - Theme toggle button wiring
   - Modal open/close helpers (with focus management)
   - Filter chip group behavior
   - Onboarding rail rendering
   - Shared nav injection helper (so all pages share the same nav)
   ========================================================================== */

(function (global) {
  'use strict';

  // ---- Theme toggle ----
  function initThemeToggles() {
    document.querySelectorAll('[data-theme-toggle]').forEach(btn => {
      btn.addEventListener('click', () => {
        const next = (global.UxState.getTheme() === 'light') ? 'dark' : 'light';
        global.UxState.setTheme(next);
      });
    });
  }

  // ---- Modal helpers (with focus management for WCAG §2.4.3, §2.4.11) ----
  let lastFocus = null;
  function openModal(id) {
    const m = document.getElementById(id);
    if (!m) return;
    lastFocus = document.activeElement;
    m.classList.add('is-open');
    m.setAttribute('aria-hidden', 'false');
    const focusable = m.querySelector('[autofocus], button, [href], input, select, textarea');
    if (focusable) setTimeout(() => focusable.focus(), 30);
    document.addEventListener('keydown', onEsc);
    document.body.style.overflow = 'hidden';
  }
  function closeModal(id) {
    const m = document.getElementById(id);
    if (!m) return;
    m.classList.remove('is-open');
    m.setAttribute('aria-hidden', 'true');
    document.removeEventListener('keydown', onEsc);
    document.body.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function onEsc(e) {
    if (e.key === 'Escape') {
      const open = document.querySelector('.modal-backdrop.is-open');
      if (open) closeModal(open.id);
    }
  }

  // ---- Filter chip group ----
  // <div data-chip-group="status">… <button class="chip is-active" data-filter="all">…</button></div>
  function initChipGroups() {
    document.querySelectorAll('[data-chip-group]').forEach(group => {
      const key = group.getAttribute('data-chip-group');
      group.addEventListener('click', (e) => {
        const chip = e.target.closest('.chip');
        if (!chip || !group.contains(chip)) return;
        group.querySelectorAll('.chip').forEach(c => c.classList.remove('is-active'));
        chip.classList.add('is-active');
        const filter = chip.getAttribute('data-filter');
        document.dispatchEvent(new CustomEvent('ibismuh:filter', {
          detail: { group: key, filter }
        }));
      });
    });
  }

  // ---- Onboarding rail ----
  function renderOnboardingRail(containerId) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const steps = [
      { id: 'first-production', label: 'Create your first production' },
      { id: 'six-formats',      label: 'Understand the six video formats' },
      { id: 'guided-wb',        label: 'Guided Whiteboard creation' },
      { id: 'stage-tour',       label: 'Walk through the 7 production stages' },
      { id: 'shortcuts',        label: 'Learn keyboard shortcuts' },
      { id: 'troubleshoot',     label: 'Contextual troubleshooting' }
    ];
    const state = global.UxState.onboardingState();
    el.innerHTML = steps.map(s => {
      const done = state.completedSteps.includes(s.id);
      const active = state.resumeAt === s.id && !done;
      return `<div class="onboard-step ${active ? 'is-active' : ''} ${done ? 'is-done' : ''}" data-step="${s.id}" role="button" tabindex="0">
        <span class="onboard-step__num">${done ? '<i data-lucide="check" data-size="12"></i>' : (steps.indexOf(s) + 1)}</span>
        <span class="onboard-step__label">${s.label}</span>
      </div>`;
    }).join('');
    el.querySelectorAll('.onboard-step').forEach(step => {
      step.addEventListener('click', () => {
        const id = step.getAttribute('data-step');
        global.UxState.completeOnboardingStep(id);
        renderOnboardingRail(containerId);
        if (global.App) global.App.toast('Onboarding step marked complete', 'success');
      });
      step.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); step.click(); }
      });
    });
    if (global.renderIcons) global.renderIcons(el);
  }

  // ---- Stage badge renderer (used by multiple pages) ----
  function stageBadge(stageId) {
    const stages = global.UxState.stages();
    const idx = stages.findIndex(s => s.id === stageId);
    const stage = stages[idx];
    if (!stage) return '';
    return `<span class="badge badge--primary"><i data-lucide="${stage.icon}" data-size="12"></i> Stage ${idx + 1}/7 · ${stage.label}</span>`;
  }

  // ---- Project name lookup ----
  function projectName(id) {
    const p = global.UxState.project(id);
    return p ? p.name : 'Unknown project';
  }

  // ---- Boot ----
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initThemeToggles();
      initChipGroups();
    });
  } else {
    initThemeToggles();
    initChipGroups();
  }

  global.UxApp = {
    openModal, closeModal,
    initThemeToggles, initChipGroups,
    renderOnboardingRail,
    stageBadge, projectName
  };
})(window);
