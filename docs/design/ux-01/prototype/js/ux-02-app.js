/* ==========================================================================
   Ibismuh Studio — UX-02 page behavior
   Companion to ux-02-state.js. Provides:
   - Theme toggle button wiring
   - Modal open/close helpers (full WCAG 2.2 dialog accessibility)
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

  // ---- Modal helpers (WCAG 2.2 §2.4.3, §2.4.11 — full dialog accessibility) ----
  //
  // Implements:
  // - Initial focus: first focusable element (or the dialog container)
  // - Tab and Shift+Tab focus containment (focus trap)
  // - Background interaction isolation (inert + aria-hidden)
  // - Escape handling (closes top dialog only)
  // - Focus restoration (to the element focused before opening)
  // - Accessible names and dialog semantics (role, aria-modal, aria-labelledby)
  // - Safe handling of multiple dialogs (stack management)

  // The dialog stack — bottom = first opened, top = last opened.
  const dialogStack = [];

  // Selector for focusable elements inside a dialog
  const FOCUSABLE_SELECTOR = [
    'button:not([disabled]):not([hidden])',
    '[href]:not([hidden])',
    'input:not([disabled]):not([hidden])',
    'select:not([disabled]):not([hidden])',
    'textarea:not([disabled]):not([hidden])',
    '[tabindex]:not([tabindex="-1"]):not([hidden])',
    '[contenteditable]:not([hidden])'
  ].join(', ');

  function getFocusableElements(dialog) {
    const els = dialog.querySelectorAll(FOCUSABLE_SELECTOR);
    const visible = [];
    els.forEach(el => {
      if (el.offsetParent !== null || el.getClientRects().length > 0) {
        visible.push(el);
      }
    });
    return visible;
  }

  function openModal(id) {
    const dialog = document.getElementById(id);
    if (!dialog) return;
    if (dialog.classList.contains('is-open')) return;

    const priorFocus = document.activeElement;

    const prevTop = dialogStack[dialogStack.length - 1];
    if (prevTop) {
      prevTop.dialog.removeEventListener('keydown', prevTop.keyHandler);
    }

    dialog.classList.add('is-open');
    dialog.setAttribute('aria-hidden', 'false');

    if (!dialog.getAttribute('role')) {
      dialog.setAttribute('role', 'dialog');
    }
    dialog.setAttribute('aria-modal', 'true');

    if (!dialog.getAttribute('aria-labelledby') && !dialog.getAttribute('aria-label')) {
      const titleEl = dialog.querySelector('.modal__title, [data-modal-title], h2, h3');
      if (titleEl) {
        if (!titleEl.id) titleEl.id = id + '-title';
        dialog.setAttribute('aria-labelledby', titleEl.id);
      }
    }

    isolateBackground(dialog);
    document.body.style.overflow = 'hidden';

    const keyHandler = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeModal(id);
        return;
      }
      if (e.key === 'Tab') {
        const focusable = getFocusableElements(dialog);
        if (focusable.length === 0) {
          e.preventDefault();
          dialog.focus();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;

        if (e.shiftKey) {
          if (active === first || active === dialog || !dialog.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (active === last || !dialog.contains(active)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    dialog.addEventListener('keydown', keyHandler);
    dialogStack.push({ id, dialog, priorFocus, keyHandler });

    if (!dialog.hasAttribute('tabindex')) {
      dialog.setAttribute('tabindex', '-1');
    }
    const focusable = getFocusableElements(dialog);
    const target = focusable.find(el => el.hasAttribute('autofocus')) || focusable[0] || dialog;
    setTimeout(() => target.focus(), 30);
  }

  function closeModal(id) {
    const idx = dialogStack.findIndex(d => d.id === id);
    if (idx === -1) return;

    const entry = dialogStack[idx];
    const dialog = entry.dialog;

    dialog.classList.remove('is-open');
    dialog.setAttribute('aria-hidden', 'true');
    dialog.removeEventListener('keydown', entry.keyHandler);

    dialogStack.splice(idx, 1);

    const newTop = dialogStack[dialogStack.length - 1];
    if (newTop) {
      newTop.dialog.addEventListener('keydown', newTop.keyHandler);
      isolateBackground(newTop.dialog);
    } else {
      restoreBackground();
      document.body.style.overflow = '';
    }

    if (entry.priorFocus && entry.priorFocus.focus) {
      entry.priorFocus.focus();
    }
  }

  function isolateBackground(dialog) {
    document.querySelectorAll('[data-ux-inert]').forEach(el => {
      el.removeAttribute('inert');
      el.removeAttribute('aria-hidden');
      el.removeAttribute('data-ux-inert');
    });

    let walkContext = dialog.parentElement;
    while (walkContext && walkContext !== document.body) {
      walkContext.childNodes.forEach(node => {
        if (node === dialog || (node.nodeType === Node.ELEMENT_NODE && node.contains(dialog))) return;
        if (node.nodeType === Node.ELEMENT_NODE && node !== dialog) {
          node.setAttribute('inert', '');
          node.setAttribute('aria-hidden', 'true');
          node.setAttribute('data-ux-inert', '');
        }
      });
      walkContext = walkContext.parentElement;
    }

    document.body.childNodes.forEach(node => {
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      if (node.contains(dialog) || node === dialog) return;
      node.setAttribute('inert', '');
      node.setAttribute('aria-hidden', 'true');
      node.setAttribute('data-ux-inert', '');
    });
  }

  function restoreBackground() {
    document.querySelectorAll('[data-ux-inert]').forEach(el => {
      el.removeAttribute('inert');
      el.removeAttribute('aria-hidden');
      el.removeAttribute('data-ux-inert');
    });
  }

  // ---- Filter chip group ----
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
      { id: 'six-lanes',        label: 'Understand the six engine lanes' },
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

  // ---- Stage badge renderer ----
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

  // ---- Engine lane label lookup ----
  function engineLaneLabel(id) {
    const lane = global.UxState.engineLane ? global.UxState.engineLane(id) : null;
    return lane ? lane.label : id;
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
    stageBadge, projectName, engineLaneLabel
  };
})(window);
