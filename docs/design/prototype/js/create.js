/* ==========================================================================
   Create production page behavior — UX-02-FI-A + UX-02-FI-A-R
   - Selects a production lane from the eight canonical lanes.
   - Keyboard-accessible selection (click, Enter, Space, arrow keys).
   - UX-02-FI-A-R (FIA-03): validated URL-based preselection. Dashboard
     shortcuts deep-link with ?lane=<canonical-id>; a VALID id selects the
     matching card (visually + programmatically, keyboard still works); an
     INVALID id NEVER silently selects Whiteboard — it is reported and no
     card is selected. Continue uses whatever is actually selected.
   - Persists the selected lane + a stable unique project id (NOT derived from
     array length) through the authoritative pending-draft accessor in
     ux-02-state.js (single writer; legacy slot migrated on read).
   - Lane-aware routing: Whiteboard opens its dedicated production brief;
     every other lane opens the shared lane-overview entry state. No
     non-Whiteboard lane is routed into the Whiteboard editor.
   - Navigation always rides the shared App.navigate shell — there is no
     direct window.location assignment in this file (resolves the CI lint
     navigation warning without introducing any framework dependency).
   ========================================================================== */

(function () {
  'use strict';

  // Fallback slot name ONLY for the no-UxState degraded path. The normal
  // path uses UxState._keys.PENDING_DRAFT_SLOT (single source of truth) and
  // never touches this constant.
  const PENDING_SLOT_FALLBACK = 'ibismuh-ux02-pending-draft';

  // Stable unique id independent of array length. Uses crypto.randomUUID when
  // available, else a timestamp + random fallback that still avoids collisions.
  function newProjectId() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        return 'p_' + window.crypto.randomUUID();
      }
    } catch (e) { /* fall through */ }
    return 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function pendingSlotName() {
    return (window.UxState && UxState._keys && UxState._keys.PENDING_DRAFT_SLOT) || PENDING_SLOT_FALLBACK;
  }

  // Persist the pending creation so the brief / lane overview can read it.
  // Goes through the authoritative accessor when available; the degraded
  // fallback writes the same shape under the same renamed slot.
  function persistPending(laneId, projectId, title) {
    if (window.UxState && typeof UxState.setPendingCreation === 'function') {
      UxState.setPendingCreation(laneId, projectId, title);
      return;
    }
    try {
      localStorage.setItem(pendingSlotName(), JSON.stringify({
        lane: laneId,
        project: projectId,
        title: title,
        createdAt: new Date().toISOString()
      }));
    } catch (e) { /* in-memory only; routing still carries query string */ }
  }

  // Report invalid deep links in-page (prototype feedback, not the console).
  function reportInvalidLaneParam(rawLane) {
    const hint = document.querySelector('.action-bar__info .text-xs');
    if (hint) hint.textContent = '"' + rawLane + '" is not a valid production type — pick one below';
    if (window.App && typeof App.toast === 'function') {
      App.toast('Unknown production type in link: ' + rawLane, 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const grid = document.getElementById('formatGrid');
    const continueBtn = document.getElementById('continueBtn');
    const selectedLabel = document.getElementById('selectedFormat');
    const actionBarHint = document.querySelector('.action-bar__info .text-xs');
    if (!grid || !continueBtn) return;

    const cards = Array.from(grid.querySelectorAll('.format-card'));

    function laneOf(card) {
      // data-lane is the canonical lane id; data-name is the user-facing label.
      return card.getAttribute('data-lane') || card.getAttribute('data-format') || '';
    }

    // R5.1: one Continue press routes exactly once. A double-click (or Enter
    // repeat) must not create two drafts or fire two navigations.
    let navigating = false;

    function select(card) {
      cards.forEach(c => {
        c.classList.remove('is-selected');
        c.setAttribute('aria-pressed', 'false');
      });
      card.classList.add('is-selected');
      card.setAttribute('aria-pressed', 'true');
      const name = card.getAttribute('data-name');
      if (selectedLabel) selectedLabel.textContent = name;
      // R5.1: the aria-pressed state, the action-bar label and this hint are
      // the selection feedback — no extra toast (that was a duplicate live
      // announcement of information already on screen).
      if (actionBarHint) {
        const lane = laneOf(card);
        if (lane === 'whiteboard') {
          actionBarHint.textContent = 'Opens the Whiteboard brief — step-by-step drawings with narration';
        } else {
          actionBarHint.textContent = 'Opens the ' + name + ' workspace';
        }
      }
    }

    function selectedCard() {
      return grid.querySelector('.format-card.is-selected') || null;
    }

    function focusCard(index) {
      const idx = (index + cards.length) % cards.length;
      cards[idx].focus();
      select(cards[idx]);
    }

    cards.forEach((card, index) => {
      card.addEventListener('click', () => select(card));
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          select(card);
        } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          e.preventDefault();
          focusCard(index + 1);
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          e.preventDefault();
          focusCard(index - 1);
        }
      });
    });

    // ---- FIA-03: validated URL-based preselection ----
    // Valid ?lane=<canonical-id>  → the matching card is selected (visually
    // and programmatically; aria-pressed reflects it; keyboard unaffected).
    // Invalid ?lane=<garbage>     → NOTHING is selected — never a silent
    // Whiteboard default — and the refusal is reported in-page.
    function applyDeepLink() {
      const requested = new URLSearchParams(window.location.search).get('lane');
      if (requested === null) return; // no deep link — untouched page
      const laneParam = requested.trim();
      if (laneParam === '') return;
      const valid = window.UxState && typeof UxState.isLane === 'function'
        ? UxState.isLane(laneParam)
        : cards.some(c => laneOf(c) === laneParam);
      if (!valid) {
        reportInvalidLaneParam(laneParam);
        return;
      }
      const card = cards.find(c => laneOf(c) === laneParam);
      if (card && !card.classList.contains('is-selected')) {
        select(card);
        if (actionBarHint) {
          actionBarHint.textContent = 'Pre-selected from link — ' + (card.getAttribute('data-name') || laneParam);
        }
      }
    }

    // Continue: validate the selection, persist identity, route lane-aware.
    continueBtn.addEventListener('click', (e) => {
      e.preventDefault();
      if (navigating) return; // R5.1: ignore repeat presses after routing began
      const selected = selectedCard();
      if (!selected) {
        if (window.App) window.App.toast('Pick a production type first', 'error');
        return;
      }
      const laneId = laneOf(selected);

      // Validate against the canonical registry; fall back to the page's own
      // declared ids only when the registry module is unavailable.
      let valid = !!laneId;
      if (window.UxState && typeof window.UxState.isLane === 'function') {
        valid = window.UxState.isLane(laneId);
      }
      if (!valid) {
        if (window.App) window.App.toast('That production type is not available', 'error');
        return;
      }

      const title = selected.getAttribute('data-name') || 'Untitled production';

      // UX-02-FI-R3 (WP3): the AUTHORITATIVE store creates the production
      // (stable UUID identity + starter per-production state) and persists it.
      // The legacy pending slot stays as the migration-compat mirror (same
      // project id, same meaning) — it no longer limits storage to one draft.
      let projectId = null;
      let canonicalProjectId = null;
      if (window.UxState && typeof window.UxState.createProject === 'function') {
        const created = window.UxState.createProject({ lane: laneId, title: title });
        if (created && created.ok) {
          projectId = created.project.id;
          canonicalProjectId = created.canonicalId;   // user:<uuid>
        }
      }
      if (!projectId) {
        projectId = newProjectId();
      }
      persistPending(laneId, projectId, title);
      if (!canonicalProjectId) {
        // Degraded path (store module unavailable): legacy draft canonical form.
        canonicalProjectId = (window.UxState && typeof window.UxState.canonicalIdFor === 'function')
          ? window.UxState.canonicalIdFor('draft', projectId)
          : projectId;
      }

      // Lane-aware routing. Whiteboard → its dedicated brief. Every other
      // lane → the shared lane overview entry state.
      let route;
      if (window.UxState && typeof window.UxState.laneEntryRoute === 'function') {
        route = window.UxState.laneEntryRoute(laneId, canonicalProjectId);
      }
      if (!route) {
        // Fallback that still respects lane-awareness (never Whiteboard for
        // non-Whiteboard lanes).
        if (laneId === 'whiteboard') {
          route = 'production-brief.html?lane=whiteboard&project=' + encodeURIComponent(canonicalProjectId);
        } else {
          route = 'lane-overview.html?lane=' + encodeURIComponent(laneId) + '&project=' + encodeURIComponent(canonicalProjectId);
        }
      }

      if (window.App && typeof window.App.navigate === 'function') {
        navigating = true;
        window.App.navigate(route);
      } else {
        // Degraded path (shared shell missing): honest, visible failure —
        // never a silent or direct location assignment (CI lint contract).
        const hint = actionBarHint;
        const msg = 'Navigation shell unavailable — the ' + title + ' (' + laneId + ') draft is saved; reload the page to continue';
        if (hint) hint.textContent = msg;
        if (window.App && typeof window.App.toast === 'function') {
          window.App.toast(msg, 'error');
        }
      }
    });

    applyDeepLink();
  });
})();
