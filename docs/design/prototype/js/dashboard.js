/* Dashboard-specific behavior — UX-02-FI-A-R (FIA-06)
   The lane filter used to change CSS state and fire a toast WITHOUT
   filtering anything. It now filters the actual visible project records:
   - every project card carries data-lane="<canonical lane id>" and
     data-project="<its real project identity>";
   - a filter button hides every card whose lane does not match;
   - zero matches shows an honest empty state naming the lane, with a
     one-click reset back to All;
   - the toast, when shown, reports the real visible count.
   Card routing carries identity: the Whiteboard card opens the drawing
   studio with its project id; every other lane opens the lane-aware project
   overview with its project id (never the Whiteboard editor by accident). */

document.addEventListener('DOMContentLoaded', () => {
  // ---- FIA-06: lane filter wired to real visible records ----
  const filterBar = document.getElementById('dashLaneFilter');
  const grid = document.querySelector('.project-grid');
  const emptyState = document.getElementById('dashEmptyState');
  const cards = grid ? Array.from(grid.querySelectorAll('.project-card[data-lane]')) : [];

  function laneLabel(lane) {
    if (!filterBar || !lane) return '';
    const btn = filterBar.querySelector('.segmented__btn[data-lane="' + lane + '"]');
    return btn ? btn.textContent.trim() : lane;
  }

  function applyFilter(lane) {
    let visible = 0;
    // WP3: re-query live rows so the injected user-project cards filter too.
    const live = grid ? Array.from(grid.querySelectorAll('.project-card[data-lane]')) : cards;
    live.forEach(card => {
      const match = !lane || card.getAttribute('data-lane') === lane;
      card.hidden = !match;
      card.style.display = match ? '' : 'none';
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

  // Project cards — WP4 identity-carrying routing. Every card declares
  // data-lane + data-project (canonical id); the route is computed at CLICK
  // TIME through the authoritative resolver and the shared projectRoute
  // builder — never from a hardcoded onclick string.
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
      ? 'drawing-studio.html?lane=whiteboard&project=' + encodeURIComponent(declaredProject)
      : 'ux-02/project-overview.html?lane=' + encodeURIComponent(declaredLane) + '&project=' + encodeURIComponent(declaredProject);
    if (window.App && typeof App.navigate === 'function') { App.navigate(route); return; }
    if (window.App && typeof App.toast === 'function') App.toast('Navigation shell unavailable', 'error');
  }

  document.querySelectorAll('.project-card, .continue-card').forEach(card => {
    if (card.hasAttribute('data-open-project')) {
      card.addEventListener('click', (e) => {
        if (e.target.closest('a')) return; // nested links keep their own href
        openRouted(card);
      });
    }
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (card.hasAttribute('data-open-project')) openRouted(card);
        else card.click();
      }
    });
  });

  // Retry failed render
  document.querySelectorAll('.render-item--failed .btn--secondary').forEach(btn => {
    if (btn.textContent.includes('Retry')) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const item = btn.closest('.render-item');
        const badge = item.querySelector('.badge');
        const dot = item.querySelector('.status-dot');
        badge.className = 'badge badge--success';
        badge.textContent = 'Queued';
        dot.className = 'status-dot status-dot--success';
        App.toast('Render job re-queued', 'success');
      });
    }
  });
});

/* ==========================================================================
   UX-02-FI-R3 (WP3) — user productions on the desktop dashboard
   ==========================================================================
   The authoritative store's user projects render alongside the fixture
   cards (prepended, badged "Your production"). Every injected card carries
   its canonical identity and routes through the same resolver +
   projectRoute law as the static cards; the live lane filter filters them
   too; store events re-render them on any mutation. */
(function renderUserProjectCards() {
  function openCard(cardEl) {
    const declaredProject = (cardEl.getAttribute('data-project') || '').trim();
    if (window.UxState && typeof UxState.resolveProjectIdentity === 'function') {
      const identity = UxState.resolveProjectIdentity(declaredProject);
      if (!identity.exists || !identity.lane) {
        if (window.App) App.toast('Unknown project identity "' + declaredProject + '" — nothing opened', 'error');
        return;
      }
      const route = UxState.projectRoute(identity, '');
      if (route && window.App && typeof App.navigate === 'function') { App.navigate(route); return; }
    }
    if (window.App) App.toast('Navigation shell unavailable', 'error');
  }

  function inject() {
    const gridEl = document.querySelector('.project-grid');
    if (!gridEl) return;
    gridEl.querySelectorAll('[data-user-project-card]').forEach(n => n.remove());
    if (!(window.UxState && typeof UxState.listProjects === 'function' && typeof UxState.laneById === 'function')) return;
    const laneLabel = (id) => { const l = UxState.laneById(id); return l ? l.label : id; };
    UxState.listProjects().forEach((u) => {
      const card = document.createElement('article');
      card.className = 'project-card';
      card.setAttribute('data-open-project', '');
      card.setAttribute('data-user-project-card', 'true');
      card.setAttribute('data-lane', u.laneId);
      card.setAttribute('data-project', u.canonicalId);
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.setAttribute('aria-label', 'Open ' + u.title + ' (' + laneLabel(u.laneId) + ')' + (u.isArchived ? ' — archived' : ''));
      const thumb = document.createElement('div');
      thumb.className = 'project-card__thumb';
      thumb.style.cssText = 'display:flex;align-items:center;justify-content:center;min-height:84px;background:#151821;color:#7568F5;font-weight:700;letter-spacing:0.08em;font-size:12px';
      thumb.textContent = laneLabel(u.laneId).toUpperCase();
      const body = document.createElement('div');
      body.className = 'project-card__body';
      const strong = document.createElement('strong');
      strong.className = 'truncate';
      strong.textContent = u.title;
      const meta = document.createElement('span');
      meta.className = 'text-xs text-tertiary';
      meta.textContent = 'Your production · ' + laneLabel(u.laneId) + (u.isArchived ? ' · Archived' : ' · Draft');
      body.appendChild(strong);
      body.appendChild(meta);
      card.appendChild(thumb);
      card.appendChild(body);
      gridEl.prepend(card);
      card.addEventListener('click', (e) => { if (e.target.closest('a')) return; openCard(card); });
      card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCard(card); } });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inject);
  else inject();
  document.addEventListener('ibismuh:projects-changed', inject);
})();

/* ==========================================================================
   UX-02-FI-R3 (WP3) — production lifecycle actions on user productions
   ==========================================================================
   The store already provides renameProject / duplicateProject /
   archiveProject / restoreProject / deleteProject (with the fixture
   read-only guard and the active-render-job dependency guard). This wires
   them to real dashboard controls: every user-project card gets Rename /
   Duplicate / Archive|Restore / Delete actions; rename and delete run
   through the shared WCAG dialog machinery (UxApp). Store events re-render
   the cards after every mutation. Fixture productions are NOT touched —
   the delete guard refuses them honestly. */
(function projectLifecycleActions() {
  let renameTarget = null;
  let deleteTarget = null;

  function toast(msg, kind) { if (window.App && typeof App.toast === 'function') App.toast(msg, kind || 'neutral'); }

  function actionRow(card, record) {
    if (card.querySelector('.project-card__actions')) return;
    const row = document.createElement('div');
    row.className = 'project-card__actions';
    const defs = [
      { label: 'Rename', action: 'rename' },
      { label: 'Duplicate', action: 'duplicate' },
      { label: record.isArchived ? 'Restore' : 'Archive', action: record.isArchived ? 'restore' : 'archive' },
      { label: 'Delete', action: 'delete', danger: true }
    ];
    defs.forEach((d) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tool-btn' + (d.danger ? ' tool-btn--danger' : '');
      btn.textContent = d.label;
      btn.setAttribute('data-lifecycle', d.action);
      btn.setAttribute('aria-label', d.label + ' ' + record.title);
      btn.addEventListener('click', (e) => { e.stopPropagation(); runLifecycle(d.action, card, record); });
      row.appendChild(btn);
    });
    card.appendChild(row);
  }

  function runLifecycle(action, card, record) {
    const id = record.canonicalId;
    if (action === 'rename') {
      renameTarget = id;
      const input = document.getElementById('projRenameInput');
      if (input) input.value = record.title;
      if (window.UxApp && typeof UxApp.openModal === 'function') UxApp.openModal('projRenameModal');
      return;
    }
    if (action === 'duplicate') {
      const res = UxState.duplicateProject(id);
      if (res.ok) toast('Duplicated as "' + res.project.title + '"', 'success');
      else toast('Duplicate failed — ' + (res.error || 'unknown error'), 'error');
      return;
    }
    if (action === 'archive' || action === 'restore') {
      const res = action === 'archive' ? UxState.archiveProject(id) : UxState.restoreProject(id);
      if (res.ok) toast((action === 'archive' ? 'Archived "' : 'Restored "') + record.title + '"', 'success');
      else toast((action === 'archive' ? 'Archive' : 'Restore') + ' failed — ' + (res.error || 'unknown error'), 'error');
      return;
    }
    if (action === 'delete') {
      deleteTarget = id;
      const detail = document.getElementById('projDeleteDetail');
      if (detail) detail.textContent = 'This permanently removes "' + record.title + '" and its stored scenes. Seed fixture productions are read-only and refuse deletion; queued render jobs on this production are cancelled.';
      if (window.UxApp && typeof UxApp.openModal === 'function') UxApp.openModal('projDeleteModal');
      return;
    }
  }

  function augment() {
    if (!(window.UxState && typeof UxState.listProjects === 'function')) return;
    const byCanonical = {};
    UxState.listProjects().forEach((u) => { byCanonical[u.canonicalId] = u; });
    document.querySelectorAll('[data-user-project-card]').forEach((card) => {
      const rec = byCanonical[(card.getAttribute('data-project') || '').trim()];
      if (rec) actionRow(card, rec);
    });
  }

  function bindDialogs() {
    const renameInput = document.getElementById('projRenameInput');
    const renameConfirm = document.getElementById('projRenameConfirm');
    if (renameConfirm) renameConfirm.addEventListener('click', () => {
      if (!renameTarget) return;
      const value = renameInput ? renameInput.value : '';
      const res = UxState.renameProject(renameTarget, value);
      if (res.ok) toast('Renamed to "' + res.project.title + '"', 'success');
      else toast('Rename rejected — ' + (res.error === 'empty-title' ? 'the title must not be empty' : (res.error || 'unknown error')), 'error');
      renameTarget = null;
      if (window.UxApp && typeof UxApp.closeModal === 'function') UxApp.closeModal('projRenameModal');
    });
    const deleteConfirm = document.getElementById('projDeleteConfirm');
    if (deleteConfirm) deleteConfirm.addEventListener('click', () => {
      if (!deleteTarget) return;
      const res = UxState.deleteProject(deleteTarget);
      if (res.ok) toast('Production deleted', 'success');
      else if (res.error === 'fixture-project') toast('Refused — ' + (res.detail || 'seed fixtures are read-only'), 'error');
      else if (res.error === 'active-render-jobs') toast('Refused — ' + res.jobs.length + ' active render job(s); cancel or wait, then retry', 'error');
      else toast('Delete failed — ' + (res.error || 'unknown error'), 'error');
      deleteTarget = null;
      if (window.UxApp && typeof UxApp.closeModal === 'function') UxApp.closeModal('projDeleteModal');
    });
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-close');
        if (window.UxApp && typeof UxApp.closeModal === 'function') UxApp.closeModal(id);
        renameTarget = null; deleteTarget = null;
      });
    });
  }

  function boot() { bindDialogs(); augment(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  document.addEventListener('ibismuh:projects-changed', augment);
})();
