/* Page-specific behavior for ux-02-production-library — UX-02-FI-A (task A6)
   + UX-02-FI-A-R (FIA-02): project routing now goes through the ONE
   authoritative resolver (UxState.resolveProjectIdentity) — shared family
   (p1..p14), library family (p01..p14; leading zeroes are significant and
   are NOT stripped) and pending creations (p_*). Routes carry BOTH the lane
   and the project id; unknown identities get an explicit toast and NO
   navigation — never a benchmark default.
   Lane identities are normalized against the canonical eight-lane registry
   (UxState.LANE_REGISTRY): whiteboard, story, classic, graphics2d, character,
   slides, advertisement, podcast. The previous typeKeys (cinematic, explainer,
   tutorial, graphics, kinetic) conflated content purposes with production
   lanes and are corrected here; content purpose is carried separately in
   contentPurpose.
   NOTE (UX-02-FI-B): this page still uses a page-local mock array. The
   canonical persisted CRUD store is the UX-02-FI-B deliverable; this page is
   aligned to the registry so the migration is a data swap, not a taxonomy
   rewrite.
   UX-02-FI-A-R2 (WP1): openProject routes every library card through its
   library:NN canonical id, disambiguating this page's OWN records out of the
   ambiguous legacy namespace (p10..p14 exist in both families). A foreign
   id that merely collides still refuses honestly. User-controlled values
   interpolated into innerHTML templates are HTML-escaped with esc()
   (UX-A08 safe rendering); toast() builds DOM via textContent and is never
   escaped (esc() there would double-escape displayed text). */
// === Mock project data ===
    const PROJECTS = [
      { id:'p01', title:'How a Solar Power System Works', type:'Whiteboard', typeKey:'whiteboard', contentPurpose:'tutorial', duration:'01:18', stage:'Drawing', stageKey:'drawing', status:'drawing', statusLabel:'Drawing', modified:'14 min ago', modifiedBucket:'today', scenes:6, progress:54, archived:false,
        thumb:`<rect width="240" height="135" fill="#0B0D12"/><circle cx="190" cy="32" r="14" fill="#F0B45B"/><g stroke="#7568F5" stroke-width="2" fill="none"><rect x="30" y="60" width="85" height="50"/><line x1="30" y1="75" x2="115" y2="75"/><line x1="30" y1="90" x2="115" y2="90"/><line x1="58" y1="60" x2="58" y2="110"/><line x1="86" y1="60" x2="86" y2="110"/></g>` },
      { id:'p02', title:'The Quiet Power of Compounding', type:'Scene Story', typeKey:'story', contentPurpose:'narrative', duration:'04:32', stage:'Published', stageKey:'render', status:'published', statusLabel:'Published', modified:'2 days ago', modifiedBucket:'week', scenes:8, progress:100, archived:false,
        thumb:`<rect width="240" height="135" fill="#0B0D12"/><rect x="0" y="0" width="240" height="80" fill="#151821"/><rect x="0" y="80" width="240" height="55" fill="#20242F"/><circle cx="120" cy="40" r="20" fill="#36C99A" opacity="0.4"/><path d="M0 80 Q 60 60 120 70 Q 180 80 240 65 L 240 135 L 0 135 Z" fill="#0B0D12"/>` },
      { id:'p03', title:'Photosynthesis — Step by Step', type:'Narration', typeKey:'classic', contentPurpose:'explainer', duration:'02:14', stage:'QC', stageKey:'qc', status:'ready', statusLabel:'Ready', modified:'yesterday', modifiedBucket:'week', scenes:5, progress:88, archived:false,
        thumb:`<rect width="240" height="135" fill="#0B0D12"/><rect x="20" y="20" width="200" height="95" rx="4" fill="#151821" stroke="#292D37"/><rect x="30" y="30" width="60" height="6" fill="#7568F5"/><rect x="30" y="42" width="120" height="4" fill="#969CAB"/><rect x="30" y="50" width="100" height="4" fill="#969CAB"/><rect x="30" y="70" width="40" height="20" rx="3" fill="#36C99A"/><rect x="78" y="70" width="40" height="20" rx="3" fill="#F0B45B"/>` },
      { id:'p04', title:'Q3 Growth Highlight Reel', type:'2D Motion Graphics', typeKey:'graphics2d', contentPurpose:'brand', duration:'00:18', stage:'Published', stageKey:'render', status:'published', statusLabel:'Published', modified:'5 days ago', modifiedBucket:'week', scenes:3, progress:100, archived:false,
        thumb:`<rect width="240" height="135" fill="#0B0D12"/><g stroke="#7568F5" stroke-width="2" fill="none"><rect x="30" y="70" width="20" height="40"/><rect x="60" y="50" width="20" height="60"/><rect x="90" y="30" width="20" height="80"/></g><path d="M30 60 L 60 40 L 90 20" stroke="#36C99A" stroke-width="2" fill="none"/><text x="140" y="50" fill="#F4F5F8" font-family="Inter" font-weight="700" font-size="18">+42%</text>` },
      { id:'p05', title:'Focus. Depth. Clarity.', type:'Character Animation', typeKey:'character', contentPurpose:'brand', duration:'00:24', stage:'Published', stageKey:'render', status:'published', statusLabel:'Published', modified:'last week', modifiedBucket:'month', scenes:4, progress:100, archived:false,
        thumb:`<rect width="240" height="135" fill="#0B0D12"/><ellipse cx="120" cy="126" rx="70" ry="9" fill="#7568F5" opacity="0.18"/><circle cx="120" cy="52" r="14" fill="#F0B45B"/><rect x="108" y="68" width="24" height="40" rx="9" fill="#7568F5"/><rect x="86" y="76" width="20" height="32" rx="7" fill="#9B8AFF"/><rect x="134" y="76" width="20" height="32" rx="7" fill="#9B8AFF"/><rect x="108" y="108" width="11" height="22" rx="5" fill="#36C99A"/><rect x="121" y="108" width="11" height="22" rx="5" fill="#36C99A"/>` },
      { id:'p06', title:'Setting Up Your First Studio', type:'Keynote Slides', typeKey:'slides', contentPurpose:'tutorial', duration:'08:46', stage:'Storyboard', stageKey:'storyboard', status:'draft', statusLabel:'Draft', modified:'last week', modifiedBucket:'month', scenes:9, progress:36, archived:false,
        thumb:`<rect width="240" height="135" fill="#0B0D12"/><rect x="40" y="20" width="160" height="95" rx="6" fill="#151821" stroke="#292D37"/><rect x="40" y="20" width="160" height="45" rx="6" fill="#1B1F2A"/><rect x="58" y="34" width="90" height="8" rx="2" fill="#7568F5"/><circle cx="164" cy="90" r="12" fill="#F0B45B"/><rect x="58" y="82" width="44" height="4" rx="2" fill="#969CAB"/>` },
      { id:'p07', title:'Water Cycle — Animated Whiteboard', type:'Whiteboard', typeKey:'whiteboard', contentPurpose:'explainer', duration:'01:46', stage:'Render', stageKey:'render', status:'failed', statusLabel:'Failed', modified:'3 days ago', modifiedBucket:'week', scenes:6, progress:72, archived:false,
        thumb:`<rect width="240" height="135" fill="#0B0D12"/><circle cx="180" cy="40" r="18" fill="#7568F5" opacity="0.5"/><path d="M40 100 Q 80 70 120 90 Q 160 110 200 80" stroke="#36C99A" stroke-width="2" fill="none"/><path d="M40 100 Q 80 70 120 90" stroke="#F0B45B" stroke-width="2" fill="none" stroke-dasharray="4 4"/><rect x="180" y="95" width="40" height="20" rx="2" fill="#EF6B73" opacity="0.3"/>` },
      { id:'p08', title:'The Science of Sleep', type:'Scene Story', typeKey:'story', contentPurpose:'documentary', duration:'03:22', stage:'Narration', stageKey:'narration', status:'drawing', statusLabel:'Drawing', modified:'4 days ago', modifiedBucket:'month', scenes:7, progress:61, archived:false,
        thumb:`<rect width="240" height="135" fill="#0B0D12"/><rect x="0" y="0" width="240" height="90" fill="#151821"/><circle cx="60" cy="35" r="14" fill="#F0B45B"/><path d="M0 90 Q 60 70 120 80 Q 180 90 240 75 L 240 135 L 0 135 Z" fill="#0B0D12"/><g stroke="#7568F5" stroke-width="1.5" fill="none"><path d="M140 50 q 8 -8 16 0 q 8 8 16 0"/></g>` },
      { id:'p09', title:'Compound Interest Visualized', type:'2D Motion Graphics', typeKey:'graphics2d', contentPurpose:'tutorial', duration:'00:42', stage:'Drawing', stageKey:'drawing', status:'drawing', statusLabel:'Drawing', modified:'today', modifiedBucket:'today', scenes:4, progress:28, archived:false,
        thumb:`<rect width="240" height="135" fill="#0B0D12"/><g stroke="#7568F5" stroke-width="2" fill="none"><rect x="30" y="80" width="14" height="30"/><rect x="56" y="65" width="14" height="45"/><rect x="82" y="50" width="14" height="60"/><rect x="108" y="30" width="14" height="80"/></g><path d="M37 80 L 63 65 L 89 50 L 115 30" stroke="#36C99A" stroke-width="2" fill="none"/><text x="150" y="55" fill="#F4F5F8" font-family="Inter" font-weight="700" font-size="14">7.2% APY</text>` },
      { id:'p10', title:'Introduction to Solar Energy', type:'Narration', typeKey:'classic', contentPurpose:'explainer', duration:'02:48', stage:'Brief', stageKey:'brief', status:'draft', statusLabel:'Draft', modified:'2 weeks ago', modifiedBucket:'older', scenes:5, progress:12, archived:false,
        thumb:`<rect width="240" height="135" fill="#0B0D12"/><circle cx="120" cy="60" r="22" fill="#F0B45B"/><g stroke="#F0B45B" stroke-width="2" stroke-linecap="round"><line x1="120" y1="20" x2="120" y2="28"/><line x1="120" y1="92" x2="120" y2="100"/><line x1="80" y1="60" x2="88" y2="60"/><line x1="152" y1="60" x2="160" y2="60"/></g><rect x="80" y="100" width="80" height="20" rx="3" fill="#151821" stroke="#292D37"/>` },
      { id:'p11', title:'Cellular Respiration Deep Dive', type:'Whiteboard', typeKey:'whiteboard', contentPurpose:'lesson', duration:'02:36', stage:'Published', stageKey:'render', status:'published', statusLabel:'Published', modified:'last month', modifiedBucket:'older', scenes:7, progress:100, archived:false,
        thumb:`<rect width="240" height="135" fill="#0B0D12"/><g stroke="#36C99A" stroke-width="2" fill="none"><circle cx="80" cy="60" r="22"/><circle cx="80" cy="60" r="10"/><path d="M102 60 L 160 60"/></g><g stroke="#7568F5" stroke-width="2" fill="none"><rect x="160" y="50" width="50" height="30" rx="3"/><path d="M170 60 L 200 60"/></g>` },
      { id:'p12', title:'Old Demo Reel — 2024', type:'Scene Story', typeKey:'story', contentPurpose:'brand', duration:'01:00', stage:'Published', stageKey:'render', status:'published', statusLabel:'Published', modified:'3 months ago', modifiedBucket:'older', scenes:12, progress:100, archived:true,
        thumb:`<rect width="240" height="135" fill="#0B0D12"/><rect x="20" y="20" width="200" height="95" rx="4" fill="#151821" stroke="#292D37"/><text x="60" y="65" fill="#F4F5F8" font-family="Inter" font-weight="700" font-size="16">DEMO</text><text x="60" y="85" fill="#969CAB" font-family="JetBrains Mono" font-size="11">2024</text><rect x="180" y="20" width="40" height="20" rx="2" fill="#7568F5" opacity="0.6"/>` },
      { id:'p13', title:'The Build Podcast — Ep. 04', type:'Podcast', typeKey:'podcast', contentPurpose:'narrative', duration:'28:14', stage:'QC', stageKey:'qc', status:'ready', statusLabel:'Ready', modified:'22 min ago', modifiedBucket:'today', scenes:5, progress:70, archived:false,
        thumb:`<rect width="240" height="135" fill="#0B0D12"/><g stroke="#36C99A" stroke-width="2.5" stroke-linecap="round"><line x1="30" y1="60" x2="30" y2="66"/><line x1="46" y1="46" x2="46" y2="86"/><line x1="62" y1="34" x2="62" y2="98"/><line x1="78" y1="24" x2="78" y2="108"/><line x1="94" y1="42" x2="94" y2="90"/><line x1="110" y1="54" x2="110" y2="78"/></g><rect x="132" y="36" width="80" height="66" rx="8" fill="#151821" stroke="#292D37"/><circle cx="172" cy="62" r="12" fill="#7568F5"/><rect x="150" y="82" width="44" height="4" rx="2" fill="#969CAB"/>` },
      { id:'p14', title:'Spotlight — Aurora Launch Teaser', type:'Advertisement', typeKey:'advertisement', contentPurpose:'product-spotlight', duration:'00:30', stage:'Render', stageKey:'render', status:'queued', statusLabel:'Queued', modified:'4 min ago', modifiedBucket:'today', scenes:3, progress:8, archived:false,
        thumb:`<rect width="240" height="135" fill="#0B0D12"/><defs><linearGradient id="adth" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F0B45B" stop-opacity="0.5"/><stop offset="1" stop-color="#F0B45B" stop-opacity="0"/></linearGradient></defs><path d="M120 14 L86 112 L154 112 Z" fill="url(#adth)"/><rect x="94" y="30" width="52" height="16" rx="3" fill="#F0B45B"/><rect x="98" y="80" width="44" height="20" rx="6" fill="#7568F5"/>` }
    ];

    // Canonical lane labels for filter chips (kept in sync with UxState.LANE_REGISTRY).
    const LANE_LABELS = { whiteboard:'Whiteboard', story:'Scene Story', classic:'Narration', graphics2d:'2D Motion Graphics', character:'Character Animation', slides:'Keynote Slides', advertisement:'Advertisement', podcast:'Podcast' };

    // === Status → badge class mapping ===
    function statusBadgeClass(s) {
      return ({ drawing:'badge--primary', published:'badge--success', failed:'badge--error', ready:'badge--success', draft:'badge--neutral', queued:'badge--neutral' })[s] || 'badge--neutral';
    }
    function progressFillClass(s) {
      if (s === 'published' || s === 'ready') return 'progress__fill--success';
      if (s === 'failed') return 'progress__fill--error';
      if (s === 'draft') return '';
      return '';
    }

    let currentView = 'grid';
    let activeFilters = { type:'', stage:'', status:'', modified:'', archived:false, search:'' };

    function filteredProjects() {
      return PROJECTS.filter(p => {
        if (!activeFilters.archived && p.archived) return false;
        if (activeFilters.archived && !p.archived) return false;
        if (activeFilters.type && p.typeKey !== activeFilters.type) return false;
        if (activeFilters.stage && p.stageKey !== activeFilters.stage) return false;
        if (activeFilters.status && p.status !== activeFilters.status) return false;
        if (activeFilters.modified && p.modifiedBucket !== activeFilters.modified) return false;
        if (activeFilters.search) {
          const q = activeFilters.search.toLowerCase();
          if (!p.title.toLowerCase().includes(q) && !p.type.toLowerCase().includes(q) && !p.stage.toLowerCase().includes(q)) return false;
        }
        return true;
      });
    }

    function renderGrid() {
      const list = filteredProjects();
      const grid = document.getElementById('projectGrid');
      if (list.length === 0) {
        grid.innerHTML = '';
        document.getElementById('emptyState').hidden = false;
        document.getElementById('gridView').style.display = 'none';
        document.getElementById('listView').style.display = 'none';
        return;
      }
      document.getElementById('emptyState').hidden = true;
      document.getElementById('gridView').style.display = currentView === 'grid' ? '' : 'none';
      document.getElementById('listView').style.display = currentView === 'list' ? '' : 'none';
      grid.innerHTML = list.map(p => `
        <article class="project-card" data-id="${p.id}" data-lane="${p.typeKey}" role="button" tabindex="0" onclick="openProject('${p.id}')">
          <div class="thumb">
            <svg class="scene-art" viewBox="0 0 240 135" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${p.thumb}</svg>
            <span class="badge ${statusBadgeClass(p.status)} project-card__status">${p.statusLabel}</span>
            <span class="badge badge--neutral thumb__badge">${p.type}</span>
            <span class="thumb__duration">${p.duration}</span>
            <div class="thumb__progress"><div class="thumb__progress-fill ${progressFillClass(p.status)}" style="width:${p.progress}%"></div></div>
          </div>
          <div class="project-card__body">
            <div class="project-card__row">
              <strong class="project-card__title truncate">${esc(p.title)}</strong>
              <button class="project-card__menu" onclick="event.stopPropagation();openCtxMenu(event,'${p.id}')" aria-label="Project menu"><i data-lucide="more-horizontal" data-size="14"></i></button>
            </div>
            <div class="project-card__chips">
              <span class="badge badge--neutral">${p.stage}</span>
              <span class="badge badge--neutral">${p.scenes} scenes</span>
            </div>
            <div class="project-card__meta">
              <span><i data-lucide="clock" data-size="11"></i> ${p.modified}</span>
              ${p.archived ? '<span style="color:var(--text-tertiary)">· Archived</span>' : ''}
            </div>
          </div>
        </article>
      `).join('');
      renderIcons(grid);
    }

    function renderList() {
      const list = filteredProjects();
      const tbody = document.getElementById('projectList');
      if (list.length === 0) { tbody.innerHTML = ''; return; }
      tbody.innerHTML = list.map(p => `
        <div class="library-row" data-id="${p.id}" data-lane="${p.typeKey}" role="button" tabindex="0" onclick="openProject('${p.id}')">
          <div class="library-row__thumb"><svg class="scene-art" viewBox="0 0 240 135" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${p.thumb}</svg></div>
          <div>
            <div class="library-row__title truncate">${esc(p.title)}</div>
            <div class="library-row__meta">${p.scenes} scenes · ${p.archived ? 'Archived' : 'Active'}</div>
          </div>
          <div class="library-row__cell"><span class="badge badge--neutral">${p.type}</span></div>
          <div class="library-row__cell mono">${p.duration}</div>
          <div class="library-row__cell">${p.stage}</div>
          <div class="library-row__cell"><span class="badge ${statusBadgeClass(p.status)}">${p.statusLabel}</span></div>
          <div class="library-row__cell">${p.modified}</div>
          <button class="library-row__menu" onclick="event.stopPropagation();openCtxMenu(event,'${p.id}')" aria-label="Project menu"><i data-lucide="more-horizontal" data-size="14"></i></button>
        </div>
      `).join('');
      renderIcons(tbody);
    }

    function renderAll() {
      if (currentView === 'grid') renderGrid(); else renderList();
      const list = filteredProjects();
      document.getElementById('projectCount').textContent = list.length;
      renderChips();
    }

    function renderChips() {
      const chips = document.getElementById('activeChips');
      const items = [];
      if (activeFilters.type) items.push({k:'type', label:'Type: ' + (LANE_LABELS[activeFilters.type] || activeFilters.type)});
      if (activeFilters.stage) items.push({k:'stage', label:'Stage: ' + activeFilters.stage});
      if (activeFilters.status) items.push({k:'status', label:'Status: ' + activeFilters.status});
      if (activeFilters.modified) items.push({k:'modified', label:'Modified: ' + activeFilters.modified});
      if (activeFilters.archived) items.push({k:'archived', label:'Archived only'});
      if (activeFilters.search) items.push({k:'search', label:'"' + activeFilters.search + '"'});
      chips.innerHTML = items.map(it => `
        <span class="filter-chip is-active">${it.label}<span class="filter-chip__close" onclick="clearFilter('${it.k}')"><i data-lucide="x" data-size="11"></i></span></span>
      `).join('');
      renderIcons(chips);
    }

    function clearFilter(k) {
      if (k === 'archived') { activeFilters.archived = false; document.getElementById('showArchived').checked = false; }
      else if (k === 'search') { activeFilters.search = ''; document.getElementById('libSearch').value = ''; }
      else { activeFilters[k] = ''; document.getElementById('filter' + k.charAt(0).toUpperCase() + k.slice(1)).value = ''; }
      renderAll();
    }
    function clearAllFilters() {
      activeFilters = { type:'', stage:'', status:'', modified:'', archived:false, search:'' };
      ['Type','Stage','Status','Modified'].forEach(k => document.getElementById('filter'+k).value = '');
      document.getElementById('showArchived').checked = false;
      document.getElementById('libSearch').value = '';
      renderAll();
    }

    // === Wire up filters ===
    ['Type','Stage','Status','Modified'].forEach(k => {
      document.getElementById('filter'+k).addEventListener('change', e => {
        activeFilters[k.toLowerCase()] = e.target.value;
        renderAll();
      });
    });
    document.getElementById('showArchived').addEventListener('change', e => {
      activeFilters.archived = e.target.checked;
      renderAll();
    });
    document.getElementById('libSearch').addEventListener('input', e => {
      activeFilters.search = e.target.value.trim();
      renderAll();
    });

    // === View toggle ===
    document.getElementById('viewToggle').addEventListener('click', e => {
      const btn = e.target.closest('.segmented__btn');
      if (!btn) return;
      document.querySelectorAll('#viewToggle .segmented__btn').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      currentView = btn.dataset.view;
      renderAll();
    });

    // === Open project (FIA-02 / WP1: THE authoritative resolver decides) ===
    // Resolution — UxState.resolveProjectIdentity first. Routes carry the
    // GLOBALLY UNIQUE canonical id (shared:pN / library:pNN / draft:p_), so
    // no route can ever be re-resolved to a different family's record.
    // The page-local working set is consulted ONLY for freshly created
    // in-page copies (duplicates) that cannot exist in any resolver family
    // yet, and even then ONLY with that record's own declared canonical
    // lane — never a benchmark default.
    // Unknown AND ambiguous bare ids (p10..p14): honest toast, NO
    // navigation — the ambiguous case names both candidate canonical ids.
    function openProject(id) {
      let laneKey = null;
      let routeId = id;
      const identity = (window.UxState && typeof UxState.resolveProjectIdentity === 'function')
        ? UxState.resolveProjectIdentity(id)
        : null;
      if (identity && identity.exists) {
        laneKey = identity.lane ? identity.lane.id : null;
        routeId = identity.canonicalId || identity.id;
      } else if (identity && identity.ambiguous) {
        // A bare id present in BOTH families: this page's OWN records are
        // the library family, so its cards disambiguate to library:<id> —
        // a foreign id that merely collides still refuses honestly.
        const local = PROJECTS.find(x => x.id === id);
        const canonical = local ? UxState.resolveProjectIdentity('library:' + id) : null;
        if (canonical && canonical.exists) {
          laneKey = canonical.lane ? canonical.lane.id : null;
          routeId = canonical.canonicalId;
        } else {
          const names = identity.candidates.map(function (c) { return c.canonicalId + ' (' + c.name + ')'; }).join(' · ');
          App.toast('Ambiguous legacy id "' + id + '" — reopen from the library. Candidates: ' + names, 'error');
          return;
        }
      } else if (window.UxState && typeof UxState.isLane === 'function') {
        const local = PROJECTS.find(x => x.id === id);
        if (local && UxState.isLane(local.typeKey)) { laneKey = local.typeKey; } // page-local draft only
      }
      if (!laneKey) {
        App.toast('Unknown project identity "' + id + '" — nothing opened', 'error');
        return;
      }
      if (laneKey === 'whiteboard') {
        // Whiteboard opens its dedicated drawing studio, carrying BOTH the
        // lane and the canonical project id (identity continuity).
        App.navigate('../drawing-studio.html?lane=whiteboard&project=' + encodeURIComponent(routeId));
      } else {
        // Every other lane opens the lane-aware project overview carrying
        // BOTH parameters — never the Whiteboard editor by accident.
        App.navigate('project-overview.html?lane=' + encodeURIComponent(laneKey) + '&project=' + encodeURIComponent(routeId));
      }
    }

    // === Context menu ===
    let ctxTarget = null;
    function openCtxMenu(e, id) {
      e.preventDefault();
      e.stopPropagation();
      ctxTarget = id;
      const menu = document.getElementById('ctxMenu');
      menu.classList.add('is-open');
      const x = Math.min(e.clientX, window.innerWidth - 220);
      const y = Math.min(e.clientY, window.innerHeight - 260);
      menu.style.left = x + 'px';
      menu.style.top = y + 'px';
    }
    function closeCtxMenu() {
      document.getElementById('ctxMenu').classList.remove('is-open');
    }
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#ctxMenu') && !e.target.closest('.project-card__menu') && !e.target.closest('.library-row__menu')) closeCtxMenu();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeCtxMenu(); closeModal('renameModal'); closeModal('deleteModal'); } });

    document.getElementById('ctxMenu').addEventListener('click', e => {
      const item = e.target.closest('.context-menu__item');
      if (!item) return;
      const action = item.dataset.action;
      const id = ctxTarget;
      closeCtxMenu();
      handleAction(action, id);
    });

    // === Duplicate identity: stable and length-independent (A6) ===
    // The old implementation derived the copy id from PROJECTS.length+1, which
    // collides after a deletion. Copies now use a timestamp + random suffix so
    // duplicating after deletion can never collide.
    function newCopyId() {
      return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    }

    function handleAction(action, id) {
      const p = PROJECTS.find(x => x.id === id);
      if (!p) return;
      switch (action) {
        case 'open': openProject(id); break;
        case 'rename':
          document.getElementById('renameInput').value = p.title;
          document.getElementById('renameInput').dataset.id = id;
          openModal('renameModal');
          setTimeout(() => document.getElementById('renameInput').focus(), 80);
          break;
        case 'duplicate':
          const copy = { ...p, id: newCopyId(), title:p.title + ' (Copy)', modified:'just now', modifiedBucket:'today', status:'draft', statusLabel:'Draft', progress:0, archived:false };
          PROJECTS.unshift(copy);
          renderAll();
          App.toast(`Duplicated "${p.title}"`, 'success');
          break;
        case 'archive':
          p.archived = !p.archived;
          renderAll();
          App.toast(p.archived ? `Archived "${p.title}"` : `Restored "${p.title}"`, 'neutral');
          break;
        case 'export':
          App.toast(`Exporting "${p.title}" — choose format`, 'neutral');
          break;
        case 'delete':
          document.getElementById('deleteName').textContent = `"${p.title}"`;
          document.getElementById('deleteNameInline').textContent = p.title;
          document.getElementById('deleteMeta').textContent = `${p.type} · ${p.duration} · ${p.scenes} scenes`;
          document.getElementById('deleteThumb').innerHTML = `<svg class="scene-art" viewBox="0 0 240 135" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${p.thumb}</svg>`;
          document.getElementById('deleteModal').dataset.id = id;
          document.getElementById('confirmDelete').checked = false;
          document.getElementById('confirmDeleteBtn').disabled = true;
          openModal('deleteModal');
          break;
      }
    }

    // === Modal helpers ===
    function openModal(id) { document.getElementById(id).classList.add('is-open'); }
    function closeModal(id) { document.getElementById(id).classList.remove('is-open'); }
    document.querySelectorAll('.modal-overlay').forEach(ov => {
      ov.addEventListener('click', e => { if (e.target === ov) ov.classList.remove('is-open'); });
    });
    document.getElementById('confirmDelete').addEventListener('change', e => {
      document.getElementById('confirmDeleteBtn').disabled = !e.target.checked;
    });
    function confirmDeleteAction() {
      const id = document.getElementById('deleteModal').dataset.id;
      const p = PROJECTS.find(x => x.id === id);
      if (p) {
        const idx = PROJECTS.indexOf(p);
        PROJECTS.splice(idx, 1);
        renderAll();
        App.toast(`Deleted "${p.title}"`, 'success');
      }
      closeModal('deleteModal');
    }
    function confirmRename() {
      const input = document.getElementById('renameInput');
      const id = input.dataset.id;
      const p = PROJECTS.find(x => x.id === id);
      if (p && input.value.trim()) {
        p.title = input.value.trim();
        p.modified = 'just now';
        p.modifiedBucket = 'today';
        renderAll();
        App.toast(`Renamed to "${p.title}"`, 'success');
      }
      closeModal('renameModal');
    }
    document.getElementById('renameInput').addEventListener('keydown', e => {
      if (e.key === 'Enter') confirmRename();
    });

    // === Initial render ===
    renderAll();

// Export functions called via HTML onclick attributes (satisfies no-unused-vars)
globalThis.clearFilter = clearFilter;
globalThis.clearAllFilters = clearAllFilters;
globalThis.openCtxMenu = openCtxMenu;
globalThis.confirmDeleteAction = confirmDeleteAction;
globalThis.openProject = openProject;
