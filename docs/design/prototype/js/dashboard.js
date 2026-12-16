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
    cards.forEach(card => {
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

  // Project cards — show hover affordance
  document.querySelectorAll('.project-card, .continue-card').forEach(card => {
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        card.click();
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
