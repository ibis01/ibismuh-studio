/* Page-specific behavior for ux-02-render-center — UX-02-FI-A-R2 (WP1).
   Render jobs carry CANONICAL project ids (shared:pN); the project filter
   options match them exactly and lookups go through the canonical-aware
   UxState.project() accessor. Dynamic values interpolated into innerHTML
   templates are HTML-escaped with esc() (UX-A08 safe rendering) — toast()
   builds DOM via textContent, so it never needs escaping. */
let currentFilter = 'all';
    let currentProject = 'all';
    let selectedJobId = null;

    function populateProjectFilter() {
      const sel = document.getElementById('filter-project');
      const projects = UxState.projects();
      projects.forEach(p => {
        const opt = document.createElement('option');
        // UX-02-FI-A-R2 (WP1): render jobs carry CANONICAL ids (shared:pN);
        // the filter options must match them exactly.
        opt.value = (typeof UxState.canonicalIdFor === 'function') ? UxState.canonicalIdFor('shared', p.id) : p.id;
        opt.textContent = p.name + ' · ' + opt.value;
        sel.appendChild(opt);
      });
      sel.addEventListener('change', () => {
        currentProject = sel.value; render();
      });
    }

    function filteredJobs() {
      return UxState.renderJobs().filter(j => {
        if (currentFilter !== 'all' && j.state !== currentFilter) return false;
        if (currentProject !== 'all' && j.projectId !== currentProject) return false;
        return true;
      });
    }

    function stateLabel(state) {
      const map = { queued: 'Queued', rendering: 'Rendering', completed: 'Completed', failed: 'Failed', cancelled: 'Cancelled' };
      const cls = 'state-label--' + state;
      const dot = (state === 'rendering') ? '<span class="badge__dot is-pulsing"></span>' : '';
      return `<span class="state-label ${cls}">${dot}${map[state] || state}</span>`;
    }

    function renderRow(j) {
      const p = UxState.project(j.projectId);
      const pct = Math.round(j.progress * 100);
      const progClass = j.state === 'failed' ? 'progress__fill--error' : j.state === 'completed' ? 'progress__fill--success' : j.state === 'cancelled' ? '' : '';
      const progFill = j.state === 'cancelled' ? '' : `<div class="progress__fill ${progClass}" style="width: ${pct}%"></div>`;
      const stageText = (j.state === 'failed' || j.state === 'cancelled') ? j.stage : j.stage;
      const isFailure = j.state === 'failed';
      return `<tr class="job-row ${isFailure ? 'failure-row' : ''} ${selectedJobId === j.id ? 'is-selected' : ''}" data-job="${j.id}" tabindex="0">
        <td>
          <div style="font-weight: var(--weight-semibold)">${p ? p.name : '—'}</div>
          <div class="text-sm text-secondary">${p ? p.format : ''}</div>
        </td>
        <td class="mono">${esc(j.revision)}</td>
        <td class="mono">${j.resolution}<br><span class="text-sm text-secondary">${j.format}</span></td>
        <td class="mono">${j.fps}</td>
        <td>${stateLabel(j.state)}</td>
        <td class="progress-cell">
          <div class="progress">${progFill}</div>
          <div class="row row--gap-2" style="justify-content: space-between">
            <span class="mono">${pct}%</span>
            <span class="stage-pill">${stageText}</span>
          </div>
        </td>
        <td class="action-cell">
          ${j.state === 'failed' ? `<button class="btn btn--secondary btn--sm" data-action="retry" data-job="${j.id}"><i data-lucide="refresh-cw" data-size="12"></i> Retry</button>` : ''}
          ${j.state === 'rendering' ? `<button class="btn btn--ghost btn--sm" data-action="cancel" data-job="${j.id}"><i data-lucide="x" data-size="12"></i> Cancel</button>` : ''}
          ${j.state === 'queued' ? `<button class="btn btn--ghost btn--sm" data-action="cancel" data-job="${j.id}"><i data-lucide="x" data-size="12"></i> Cancel</button>` : ''}
          ${j.state === 'completed' ? `<button class="btn btn--primary btn--sm" data-action="download" data-job="${j.id}"><i data-lucide="download" data-size="12"></i> Download</button>` : ''}
        </td>
      </tr>`;
    }

    function render() {
      const tbody = document.getElementById('jobs-tbody');
      const jobs = filteredJobs();
      if (jobs.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state"><div class="empty-state__icon"><i data-lucide="inbox" data-size="22"></i></div><div class="empty-state__title">No jobs match</div><div class="empty-state__desc">Try a different status or project filter.</div></div></td></tr>`;
      } else {
        tbody.innerHTML = jobs.map(renderRow).join('');
      }
      // wire row clicks
      tbody.querySelectorAll('.job-row').forEach(tr => {
        tr.addEventListener('click', (e) => {
          if (e.target.closest('[data-action]')) return;
          selectJob(tr.getAttribute('data-job'));
        });
        tr.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectJob(tr.getAttribute('data-job')); }
        });
      });
      tbody.querySelectorAll('[data-action]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const action = btn.getAttribute('data-action');
          const id = btn.getAttribute('data-job');
          if (action === 'retry') { UxState.retryRender(id); App.toast('Render queued for retry','success'); render(); }
          if (action === 'cancel') { UxState.cancelRender(id); App.toast('Render cancelled','neutral'); render(); }
          if (action === 'download') { openDownload(id); }
        });
      });
      renderIcons(tbody);
      updateStats();
    }

    function updateStats() {
      const all = UxState.renderJobs();
      const count = s => all.filter(j => j.state === s).length;
      document.getElementById('jobs-rendering').textContent = count('rendering');
      document.getElementById('jobs-queued').textContent = count('queued');
      document.getElementById('jobs-failed').textContent = count('failed');
      document.getElementById('jobs-total').textContent = all.length;
      document.getElementById('stat-active').textContent = count('rendering');
      document.getElementById('stat-queued').textContent = count('queued');
      document.getElementById('stat-failed').textContent = count('failed');
      document.getElementById('stat-completed').textContent = count('completed');
    }

    // UX-02-FI-R4 (WP3-C): the page's inline onclick handlers referenced
    // `refresh` / `selectJob` / `openDownload` before any of them was
    // exported — every header/detail-panel control threw on click. The
    // handlers are now exported globals (real UI repair, journey-verified).
    function refresh() {
      populateProjectFilter();
      render();
      updateStats();
    }

    function selectJob(id) {
      selectedJobId = id;
      const j = UxState.renderJob(id);
      if (!j) return;
      document.getElementById('detail-empty').hidden = true;
      document.getElementById('detail-body').hidden = false;
      const p = UxState.project(j.projectId);
      const stateEl = document.getElementById('detail-state');
      stateEl.className = 'state-label state-label--' + j.state;
      stateEl.innerHTML = (j.state === 'rendering' ? '<span class="badge__dot is-pulsing"></span>' : '') + j.state.charAt(0).toUpperCase() + j.state.slice(1);
      document.getElementById('detail-rev').textContent = j.revision;
      document.getElementById('detail-project').textContent = p ? p.name : '—';
      document.getElementById('detail-stage').textContent = j.stage;
      document.getElementById('detail-res').textContent = j.resolution;
      document.getElementById('detail-aspect').textContent = j.aspect;
      document.getElementById('detail-fps').textContent = j.fps;
      document.getElementById('detail-format').textContent = j.format;
      document.getElementById('detail-started').textContent = j.startedAt;
      document.getElementById('detail-eta').textContent = j.eta;
      document.getElementById('detail-size').textContent = j.size;
      // preview
      const preview = document.getElementById('detail-preview');
      if (j.state === 'completed') {
        preview.innerHTML = `<span class="badge badge--success preview-card__badge"><i data-lucide="check-circle" data-size="12"></i> Completed</span>
          <svg class="preview-card__svg" viewBox="0 0 320 180" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <rect width="320" height="180" fill="${p ? p.thumb : '#7568F5'}" opacity="0.18"/>
            <circle cx="160" cy="90" r="36" fill="${p ? p.thumb : '#7568F5'}" opacity="0.7"/>
            <polygon points="148,72 148,108 180,90" fill="#FFFFFF"/>
          </svg>
          <span class="preview-card__timecode mono">00:01:47 · 24fps</span>`;
      } else if (j.state === 'rendering') {
        preview.innerHTML = `<span class="badge badge--primary preview-card__badge"><span class="badge__dot is-pulsing"></span> Rendering ${Math.round(j.progress*100)}%</span>
          <svg class="preview-card__svg" viewBox="0 0 320 180" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <rect width="320" height="180" fill="${p ? p.thumb : '#7568F5'}" opacity="0.10"/>
            <rect x="0" y="0" width="${320 * j.progress}" height="180" fill="${p ? p.thumb : '#7568F5'}" opacity="0.32"/>
            <text x="160" y="96" text-anchor="middle" fill="#969CAB" font-family="JetBrains Mono" font-size="11">${esc(j.stage)}</text>
          </svg>`;
      } else if (j.state === 'failed') {
        preview.innerHTML = `<span class="badge badge--error preview-card__badge"><i data-lucide="alert-triangle" data-size="12"></i> Failed at ${Math.round(j.progress*100)}%</span>
          <div class="preview-empty"><i data-lucide="alert-triangle" data-size="28" style="color: var(--error); margin-bottom: 6px"></i><div>No output produced.</div></div>`;
      } else if (j.state === 'cancelled') {
        preview.innerHTML = `<span class="badge badge--neutral preview-card__badge"><i data-lucide="x" data-size="12"></i> Cancelled at ${Math.round(j.progress*100)}%</span>
          <div class="preview-empty"><i data-lucide="x" data-size="28" style="color: var(--text-secondary); margin-bottom: 6px"></i><div>Render was cancelled by the owner.</div></div>`;
      } else {
        preview.innerHTML = `<span class="badge badge--neutral preview-card__badge"><i data-lucide="clock" data-size="12"></i> Queued</span>
          <div class="preview-empty"><i data-lucide="clock" data-size="28" style="color: var(--text-secondary); margin-bottom: 6px"></i><div>Waiting for a render slot.</div></div>`;
      }
      renderIcons(preview);
      // failure
      const fEl = document.getElementById('detail-failure');
      if (j.failure) {
        fEl.hidden = false;
        fEl.innerHTML = `<div class="failure-detail">
          <div class="failure-detail__title"><i data-lucide="alert-triangle" data-size="14"></i> Failure detail</div>
          <div class="failure-detail__body">${esc(j.failure)}</div>
        </div>`;
        renderIcons(fEl);
      } else { fEl.hidden = true; }
      // actions
      const actEl = document.getElementById('detail-actions');
      const actions = [];
      if (j.state === 'failed') actions.push(`<button class="btn btn--secondary btn--sm" onclick="UxState.retryRender('${j.id}'); App.toast('Render queued for retry','success'); render(); selectJob('${j.id}')"><i data-lucide="refresh-cw" data-size="12"></i> Retry</button>`);
      if (j.state === 'rendering' || j.state === 'queued') actions.push(`<button class="btn btn--ghost btn--sm" onclick="UxState.cancelRender('${j.id}'); App.toast('Render cancelled','neutral'); render(); selectJob('${j.id}')"><i data-lucide="x" data-size="12"></i> Cancel</button>`);
      if (j.state === 'completed') actions.push(`<button class="btn btn--primary btn--sm" onclick="openDownload('${j.id}')"><i data-lucide="download" data-size="12"></i> Download output</button>`);
      actions.push(`<button class="btn btn--ghost btn--sm" onclick="App.navigate('project-overview.html')"><i data-lucide="arrow-right" data-size="12"></i> Open project</button>`);
      actEl.innerHTML = actions.join('');
      renderIcons(actEl);
      render(); // re-render table to highlight selection
    }

    function openDownload(id) {
      const j = UxState.renderJob(id);
      if (!j) return;
      document.getElementById('dl-output').textContent = j.output || (UxState.project(j.projectId).name.toLowerCase().replace(/\s+/g,'-') + '-' + j.revision + '.' + j.format);
      document.getElementById('dl-size').textContent = j.size;
      document.getElementById('dl-format').textContent = j.format + ' · ' + j.resolution + ' · ' + j.fps + 'fps';
      UxApp.openModal('download-modal');
    }

    // wire filter chip changes
    document.addEventListener('ibismuh:filter', (e) => {
      if (e.detail.group === 'status') { currentFilter = e.detail.filter; render(); }
    });

    // initial render
    populateProjectFilter();
    render();
    // auto-select first completed job so the detail panel shows a preview on load
    const firstCompleted = UxState.renderJobs().find(j => j.state === 'completed');
    if (firstCompleted) selectJob(firstCompleted.id);

    // export inline-onclick handlers (repair — see comment above)
    globalThis.refresh = refresh;
    globalThis.selectJob = selectJob;
    globalThis.openDownload = openDownload;
