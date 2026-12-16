/* ==========================================================================
   Create production page behavior — UX-02-FI-A
   - Selects a production lane from the eight canonical lanes.
   - Keyboard-accessible selection (click, Enter, Space, arrow keys).
   - Persists the selected lane + a stable unique project id (NOT derived from
     array length) so downstream pages carry the real identity. This is a
     lightweight "pending creation" session, intentionally NOT a competing
     permanent project store — UX-02-FI-B owns the canonical CRUD store.
   - Lane-aware routing: Whiteboard opens its dedicated production brief;
     every other lane opens the shared lane-overview entry state. No
     non-Whiteboard lane is routed into the Whiteboard editor.
   - The undefined event-parameter defect (the old handler called
     e.preventDefault() without declaring `e`) is corrected.
   ========================================================================== */

(function () {
  'use strict';

  const PENDING_KEY = 'ibismuh-ux02-pending-creation';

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

  // Persist the pending creation so the brief / lane overview can read it.
  function persistPending(laneId, projectId, title) {
    try {
      localStorage.setItem(PENDING_KEY, JSON.stringify({
        lane: laneId,
        project: projectId,
        title: title,
        createdAt: new Date().toISOString()
      }));
    } catch (e) { /* in-memory only; routing still carries query string */ }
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

    function select(card) {
      cards.forEach(c => {
        c.classList.remove('is-selected');
        c.setAttribute('aria-pressed', 'false');
      });
      card.classList.add('is-selected');
      card.setAttribute('aria-pressed', 'true');
      const name = card.getAttribute('data-name');
      if (selectedLabel) selectedLabel.textContent = name;
      if (actionBarHint) {
        const lane = laneOf(card);
        if (lane === 'whiteboard') {
          actionBarHint.textContent = 'Opens the dedicated Whiteboard brief → drawing studio flow';
        } else {
          actionBarHint.textContent = 'Opens the ' + name + ' lane overview (dedicated workflow arrives in a later milestone)';
        }
      }
      if (window.App && typeof window.App.toast === 'function') {
        window.App.toast(name + ' selected', 'neutral');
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

    // Continue: validate the selection, persist identity, route lane-aware.
    // The old handler called e.preventDefault() without declaring the event
    // parameter — corrected here by declaring `e` and only acting on a real
    // selection. Inline onclick navigation is removed from the HTML.
    continueBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const selected = selectedCard();
      if (!selected) {
        if (window.App) window.App.toast('Pick a production type first', 'error');
        return;
      }
      const laneId = laneOf(selected);

      // Validate against the canonical registry if available; otherwise
      // accept any non-empty data-lane the page declared.
      let valid = !!laneId;
      if (window.UxState && typeof window.UxState.isLane === 'function') {
        valid = window.UxState.isLane(laneId);
      }
      if (!valid) {
        if (window.App) window.App.toast('That production type is not available', 'error');
        return;
      }

      const projectId = newProjectId();
      const title = selected.getAttribute('data-name') || 'Untitled production';
      persistPending(laneId, projectId, title);

      // Lane-aware routing. Whiteboard → its dedicated brief. Every other
      // lane → the shared lane overview entry state.
      let route;
      if (window.UxState && typeof window.UxState.laneEntryRoute === 'function') {
        route = window.UxState.laneEntryRoute(laneId, projectId);
      }
      if (!route) {
        // Fallback that still respects lane-awareness (never Whiteboard for
        // non-Whiteboard lanes).
        if (laneId === 'whiteboard') {
          route = 'production-brief.html?lane=whiteboard&project=' + encodeURIComponent(projectId);
        } else {
          route = 'lane-overview.html?lane=' + encodeURIComponent(laneId) + '&project=' + encodeURIComponent(projectId);
        }
      }

      if (window.App && typeof window.App.navigate === 'function') {
        window.App.navigate(route);
      } else {
        window.location.href = route;
      }
    });
  });

  // Expose the pending-creation key for tests / downstream pages.
  globalThis.IBISMUH_PENDING_KEY = PENDING_KEY;
})();
