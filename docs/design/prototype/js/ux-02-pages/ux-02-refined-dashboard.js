/* Page-specific behavior for ux-02-refined-dashboard — UX-02-FI-A (A6)
   + UX-02-FI-A-R (CI lint remediation) + UX-02-FI-A-R2 (WP1/WP4).
   Lane filters use the CANONICAL eight-lane registry keys
   (whiteboard, story, classic, graphics2d, character, slides, podcast,
   advertisement). The legacy keys cinematic/explainer/tutorial/graphics/
   kinetic conflated content purposes with production lanes and are retired.
   Cards carry data-type="<canonical lane id>"; the filter matches it exactly.
   The dev-time canonical-lane audit previously used console.warn (a CI lint
   no-console violation). It now reports through PROTOTYPE feedback: offending
   cards are outlined and marked, and one toast names them — observable in the
   product itself, no console required.
   WP4: every [data-open-project] element (cards, Continue card, nested Resume
   action) routes through resolveProjectIdentity + projectRoute('../') at
   click/keyboard time — real resolver routing, no hardcoded destinations. */
// === WP4: identity-carrying routing for all project cards ===
// This page lives under ux-02/, so canonical routes need the ../ prefix.
    function openRouted(el) {
      const declaredProject = (el.getAttribute('data-project') || '').trim();
      const declaredLane = el.getAttribute('data-lane') || '';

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
        const route = UxState.projectRoute(identity, '../');
        if (route && window.App && typeof App.navigate === 'function') { App.navigate(route); return; }
        if (window.App && typeof App.toast === 'function') App.toast('Navigation shell unavailable', 'error');
        return;
      }

      // Degraded workspace: route ONLY with the record's own declared
      // identity — never a benchmark default.
      const route = declaredLane === 'whiteboard'
        ? '../drawing-studio.html?lane=whiteboard&project=' + encodeURIComponent(declaredProject)
        : 'project-overview.html?lane=' + encodeURIComponent(declaredLane) + '&project=' + encodeURIComponent(declaredProject);
      if (window.App && typeof App.navigate === 'function') { App.navigate(route); return; }
      if (window.App && typeof App.toast === 'function') App.toast('Navigation shell unavailable', 'error');
    }

    document.querySelectorAll('[data-open-project]').forEach(el => {
      el.addEventListener('click', (e) => {
        e.stopPropagation(); // nested actions must not re-trigger the parent card
        openRouted(el);
      });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          openRouted(el);
        }
      });
    });

// === Segmented lane filter (canonical keys) ===
    const seg = document.getElementById('filterSegmented');
    if (seg) {
      seg.addEventListener('click', (e) => {
        const btn = e.target.closest('.segmented__btn');
        if (!btn) return;
        seg.querySelectorAll('.segmented__btn').forEach(b => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        const filter = btn.dataset.filter; // '' / 'all' or a canonical lane id
        const cards = document.querySelectorAll('#projectGrid .project-card');
        let visible = 0;
        cards.forEach(card => {
          const type = card.dataset.type;
          const match = (filter === 'all' || filter === '') || (filter === type);
          card.style.display = match ? '' : 'none';
          if (match) visible++;
        });
        App.toast(`Showing ${visible} of ${cards.length} projects`, 'neutral');
      });
    }

    // === Canonical-lane audit (observable taxonomy check) ===
    // Any recent-activity card using a non-canonical lane id is outlined and
    // named via an in-page toast — the regression surfaces in the product,
    // never silently and never through the console (CI lint: no-console).
    (function auditLaneKeys() {
      if (!window.UxState || typeof UxState.isLane !== 'function') return;
      const offenders = [];
      document.querySelectorAll('#projectGrid .project-card').forEach(card => {
        const t = card.dataset.type;
        if (t && !UxState.isLane(t)) {
          offenders.push(t);
          card.setAttribute('data-lane-audit', 'non-canonical');
          card.style.outline = '2px solid var(--warning)';
        }
      });
      if (offenders.length && window.App && typeof App.toast === 'function') {
        App.toast('Taxonomy audit: ' + offenders.length + ' card(s) carry non-canonical lane ids (' + offenders.join(', ') + ')', 'error');
      }
    })();

    // === Retry failed render ===
    function retryRender(btn) {
      const item = btn.closest('.render-item');
      btn.disabled = true;
      btn.innerHTML = '<i data-lucide="loader" data-size="12"></i> Retrying…';
      renderIcons(btn);
      setTimeout(() => {
        item.classList.remove('render-item--failed');
        item.style.cursor = 'pointer';
        const head = item.querySelector('.render-item__head');
        head.querySelector('.status-dot').classList.remove('status-dot--error');
        head.querySelector('.badge').classList.remove('badge--error');
        head.querySelector('.badge').classList.add('badge--success');
        head.querySelector('.badge').textContent = 'Running';
        item.querySelector('.render-item__meta').innerHTML = '<span class="mono text-xs text-secondary">720p · 24fps</span><span class="mono text-xs text-secondary">~2 min left</span>';
        const btns = item.querySelector('.row');
        if (btns) btns.remove();
        const prog = document.createElement('div');
        prog.className = 'progress';
        prog.innerHTML = '<div class="progress__fill progress__fill--success" style="width:8%"></div>';
        item.appendChild(prog);
        App.toast('Render requeued — restarting at frame 312', 'success');
        renderIcons(item);
        // Animate progress
        let p = 8;
        const fill = prog.querySelector('.progress__fill');
        const t = setInterval(() => {
          p = Math.min(100, p + Math.random() * 10);
          fill.style.width = p + '%';
          if (p >= 100) clearInterval(t);
        }, 800);
      }, 1100);
    }

    // === Header search → command palette mock ===
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && searchInput.value.trim()) {
          App.toast(`Searching for "${searchInput.value.trim()}"…`, 'neutral');
        }
      });
    }

    // Export function called via HTML onclick handler
    globalThis.retryRender = retryRender;
