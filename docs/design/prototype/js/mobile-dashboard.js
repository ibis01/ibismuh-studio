/* Mobile dashboard behavior — UX-02-FI-A-R (FIA-06 + FIA-02)
   Two defect classes are closed on this page:

   FIA-06 — the lane filter now filters the REAL visible recent-project
   records (this page previously shipped NO filtering at all):
   - every Recent item carries data-lane="<canonical lane id>" and
     data-project="<its real project identity>";
   - a filter button hides every item whose lane does not match;
   - zero matches shows an honest empty state naming the lane, with a
     one-click reset back to All;
   - the toast, when shown, reports the real visible count.

   FIA-02 — every routed card (Continue + Recent) resolves its identity
   through the ONE authoritative resolver (UxState.resolveProjectIdentity):
   - routes carry BOTH the lane and the project id (no lane-dropping);
   - an unknown identity gets an explicit toast and NO navigation — the page
     never defaults an unknown id to a benchmark or any other project;
   - no bare location.href assignments: navigation goes through App.navigate,
     with an honest degraded failure when the shared shell is missing.
   No console diagnostics — in-page/toast feedback only (CI lint contract). */

document.addEventListener('DOMContentLoaded', () => {
  // ---- FIA-06: lane filter wired to real visible records ----
  const filterBar = document.getElementById('mDashLaneFilter');
  const list = document.getElementById('mRecentList');
  const emptyState = document.getElementById('mDashEmptyState');
  const items = list ? Array.from(list.querySelectorAll('.m-project-item[data-lane]')) : [];

  function laneLabel(lane) {
    if (!filterBar || !lane) return '';
    const btn = filterBar.querySelector('.segmented__btn[data-lane="' + lane + '"]');
    return btn ? btn.textContent.trim() : lane;
  }

  function applyFilter(lane) {
    let visible = 0;
    items.forEach(item => {
      const match = !lane || item.getAttribute('data-lane') === lane;
      item.hidden = !match;
      item.style.display = match ? '' : 'none';
      if (match) visible++;
    });
    if (emptyState) {
      const labelEl = emptyState.querySelector('[data-empty-lane]');
      if (labelEl) labelEl.textContent = laneLabel(lane) || lane;
      emptyState.hidden = !(lane && visible === 0);
    }
    if (lane && window.App && typeof App.toast === 'function') {
      App.toast('Showing ' + visible + ' ' + (laneLabel(lane) || lane) + ' project' + (visible === 1 ? '' : 's'), 'neutral');
    }
  }

  if (filterBar) {
    filterBar.addEventListener('click', (e) => {
      const btn = e.target.closest('.segmented__btn');
      if (!btn) return;
      filterBar.querySelectorAll('.segmented__btn').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      applyFilter(btn.getAttribute('data-lane') || '');
    });
  }

  const resetBtn = emptyState ? emptyState.querySelector('[data-reset-filter]') : null;
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      const allBtn = filterBar ? filterBar.querySelector('.segmented__btn[data-lane=""]') : null;
      if (allBtn) allBtn.click();
      else applyFilter('');
    });
  }

  // ---- FIA-02: identity-carrying routing through the authoritative resolver ----
  function overviewRoute(laneId, projectId) {
    return 'ux-02/project-overview.html?lane=' + encodeURIComponent(laneId)
      + '&project=' + encodeURIComponent(projectId);
  }
  function studioRoute(projectId) {
    return 'drawing-studio.html?lane=whiteboard&project=' + encodeURIComponent(projectId);
  }

  function openRouted(el) {
    const declaredLane = el.getAttribute('data-lane') || '';
    const declaredProject = (el.getAttribute('data-project') || '').trim();

    if (window.UxState && typeof UxState.resolveProjectIdentity === 'function') {
      const identity = UxState.resolveProjectIdentity(declaredProject);
      if (!identity.exists || !identity.lane) {
        const why = identity.ambiguous
          ? 'Ambiguous legacy id "' + declaredProject + '" — candidates: '
            + (identity.candidates || []).map(function (c) { return c.canonicalId + ' (' + c.name + ')'; }).join(' · ')
            + ' — reopen from the library'
          : 'Unknown project identity "' + declaredProject + '" — nothing opened';
        if (window.App && typeof App.toast === 'function') App.toast(why, 'error');
        return;
      }
      const route = UxState.projectRoute(identity, '');
      if (route && window.App && typeof App.navigate === 'function') { App.navigate(route); return; }
      if (window.App && typeof App.toast === 'function') App.toast('Navigation shell unavailable', 'error');
      return;
    }

    // Resolver module unavailable (degraded workspace): route ONLY with the
    // record's own declared identity — never a benchmark default.
    const route = declaredLane === 'whiteboard'
      ? studioRoute(declaredProject)
      : overviewRoute(declaredLane, declaredProject);
    if (window.App && typeof App.navigate === 'function') { App.navigate(route); return; }
    if (window.App && typeof App.toast === 'function') App.toast('Navigation shell unavailable', 'error');
  }

  document.querySelectorAll('[data-open-project]').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('a')) return; // nested links keep their own href
      e.preventDefault();
      openRouted(el);
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openRouted(el);
      }
    });
  });
});
