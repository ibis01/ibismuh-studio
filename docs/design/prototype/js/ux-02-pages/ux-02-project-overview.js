/* Page-specific behavior for ux-02-project-overview — UX-02-FI-A-R (FIA-01)
   Lane isolation is ENFORCED here, not merely disclosed:
   - The page reads ?project= / ?lane= and resolves identity through the ONE
     authoritative resolver (UxState.resolveProjectIdentity, FIA-02) — shared
     family (p1..p14), library family (p01..p14) and pending creations (p_*).
   - Whiteboard project  → the Whiteboard stage chrome stays, and every
     studio/brief entry point carries the real project + lane (continuity).
   - Non-Whiteboard      → Whiteboard-specific controls and stage content are
     HIDDEN (hero play, resume buttons, stage list, Whiteboard AI sections)
     and replaced by an honest lane entry panel. Nothing here can route a
     non-Whiteboard project into drawing-studio.html.
   - Unknown identity    → an explicit safe state replaces the page. The page
     NEVER defaults an unknown project to the Whiteboard benchmark (the old
     `|| 'p01'` fallback is gone; the scene-pill handler is identity-aware).
   - No project param    → explicit benchmark-demo notice; the static solar
     content is labelled as the demo, never presented as a real project.
   The old console.warn diagnostics were replaced by in-page safe states and
   toasts (CI lint: no-console). Deep stage-level content remains the
   Whiteboard benchmark until UX-02-FI-B delivers the per-project store.
   UX-02-FI-A-R2 (WP3): the page asks the ONE admission policy
   (UxState.admitProjectToLane) before rendering; new outcomes:
   whiteboard-deferred (non-demo whiteboard projects get an honest deferred
   panel naming their canonical id instead of the solar benchmark stage),
   lane-mismatch-redirect, ambiguous-identity safe state naming both
   candidates; a canonical id chip is published for every real project.
   UX-02-FI WP9 note: this file was accidentally reverted to its pre-R2
   shape by a stale-based edit; this version is the verified R2 build. */
const STAGE_INFO = {
      script: {
        title: 'Script editor',
        subtitle: 'Stage 2 of 7 · Outdated',
        body: `<p>This stage's workspace is being prepared. The <strong>Script</strong> stage lets you revise AI-generated scene beats, adjust pacing, and lock the final voiceover script.</p>
               <p>The script was last finalized <strong>1 day ago</strong>, but the Brief was revised 4 hours ago. The AI Director recommends regenerating to align with the new beginner-audience tone.</p>
               <div class="modal__list">
                 <div class="modal__list-item"><i data-lucide="check" data-size="14"></i><span>412 words across 6 scene beats — well within 60–90s target</span></div>
                 <div class="modal__list-item"><i data-lucide="check" data-size="14"></i><span>Reading level: Grade 8 — appropriate for beginner audience</span></div>
                 <div class="modal__list-item"><i data-lucide="alert-triangle" data-size="14" style="color:var(--warning)"></i><span>2 scene beats need refresh after Brief revision</span></div>
               </div>`,
        footer: `<button class="btn btn--secondary" onclick="closeModal('stageModal')">Close</button><button class="btn btn--primary" onclick="closeModal('stageModal');App.toast('Regenerating script with latest brief…','neutral')"><i data-lucide="wand" data-size="14"></i> Regenerate script</button>`
      },
      storyboard: {
        title: 'Storyboard editor',
        subtitle: 'Stage 3 of 7 · Outdated · 1 approval pending',
        body: `<p>The <strong>Storyboard</strong> workspace lets you arrange scene frames, define shot transitions, and review AI-proposed composition changes.</p>
               <p>Scene 2's frame was revised by the AI Director 14 hours ago — the solar panel geometry was tightened to fit the 16:9 safe area. The revision is pending your approval.</p>
               <div class="modal__list">
                 <div class="modal__list-item"><i data-lucide="check" data-size="14"></i><span>6 scene frames composed and locked</span></div>
                 <div class="modal__list-item"><i data-lucide="check" data-size="14"></i><span>12 shot transitions defined</span></div>
                 <div class="modal__list-item"><i data-lucide="alert-triangle" data-size="14" style="color:var(--warning)"></i><span>Scene 2 frame revision awaiting approval</span></div>
               </div>`,
        footer: `<button class="btn btn--secondary" onclick="closeModal('stageModal')">Close</button><button class="btn btn--primary" onclick="closeModal('stageModal');App.toast('Opening storyboard review…','neutral')"><i data-lucide="eye" data-size="14"></i> Open review</button>`
      },
      narration: {
        title: 'Narration editor',
        subtitle: 'Stage 5 of 7 · Pending · 1 issue',
        body: `<p>The <strong>Narration</strong> workspace lets you pick voices, generate takes, and align VO timing to scene beats.</p>
               <p>This stage is <strong>blocked</strong> by the Assets stage — finalize drawings before syncing voiceover. VO take 3 is already in review with a 1.2s drift issue.</p>
               <div class="modal__list">
                 <div class="modal__list-item"><i data-lucide="check" data-size="14"></i><span>Voice cloned from your studio profile (Ismail, neutral-warm)</span></div>
                 <div class="modal__list-item"><i data-lucide="check" data-size="14"></i><span>3 takes generated for Scene 1 hook</span></div>
                 <div class="modal__list-item"><i data-lucide="alert-triangle" data-size="14" style="color:var(--warning)"></i><span>Scene 3 has 1.2s drift — re-align needed</span></div>
               </div>`,
        footer: `<button class="btn btn--secondary" onclick="closeModal('stageModal')">Close</button><button class="btn btn--primary" onclick="closeModal('stageModal');App.toast('Opening narration editor…','neutral')"><i data-lucide="mic" data-size="14"></i> Open narration</button>`
      },
      qc: {
        title: 'Quality Review',
        subtitle: 'Stage 6 of 7 · Pending',
        body: `<p>The <strong>Quality Review</strong> workspace runs 15 automated checks across accessibility, audio levels, pacing, color contrast, and brand consistency.</p>
               <p>This stage will run automatically once narration is approved. You can preview the check suite now, but results will be incomplete.</p>
               <div class="modal__list">
                 <div class="modal__list-item"><i data-lucide="check" data-size="14"></i><span>WCAG 2.2 AA color contrast check ready</span></div>
                 <div class="modal__list-item"><i data-lucide="check" data-size="14"></i><span>Audio loudness target: -14 LUFS</span></div>
                 <div class="modal__list-item"><i data-lucide="clock" data-size="14" style="color:var(--text-tertiary)"></i><span>Pacing and shot-duration checks pending narration</span></div>
               </div>`,
        footer: `<button class="btn btn--secondary" onclick="closeModal('stageModal')">Close</button><button class="btn btn--primary" onclick="closeModal('stageModal');App.toast('Opening QC preview…','neutral')"><i data-lucide="check-circle" data-size="14"></i> Preview checks</button>`
      },
      render: {
        title: 'Render queue',
        subtitle: 'Stage 7 of 7 · 2 running · 1 failed',
        body: `<p>The <strong>Render</strong> workspace lets you queue full exports and per-scene previews, monitor progress, and download finished files.</p>
               <p>Real-time streaming render is <strong>not available</strong> on the Studio plan. Upgrade to Cinematic Pro to stream rendered frames live while drawing.</p>
               <div class="modal__list">
                 <div class="modal__list-item"><i data-lucide="loader" data-size="14" style="color:var(--success)"></i><span>Full render — scene 4/6, ~3 min remaining</span></div>
                 <div class="modal__list-item"><i data-lucide="loader" data-size="14" style="color:var(--success)"></i><span>Scene 2 preview — 720p, ~40s remaining</span></div>
                 <div class="modal__list-item"><i data-lucide="alert-triangle" data-size="14" style="color:var(--error)"></i><span>Scene 5 preview failed — OOM at frame 312, retry ready</span></div>
               </div>`,
        footer: `<button class="btn btn--secondary" onclick="closeModal('stageModal')">Close</button><button class="btn btn--danger" onclick="closeModal('stageModal');retryFailedRender()"><i data-lucide="refresh-cw" data-size="14"></i> Retry failed render</button><button class="btn btn--primary" onclick="closeModal('stageModal');App.toast('Opening render queue…','neutral')"><i data-lucide="film" data-size="14"></i> Open queue</button>`
      }
    };

    function openStageModal(stage) {
      // Stage modals are Whiteboard chrome (FIA-01): never open for a
      // non-Whiteboard context even if markup changes later.
      if (PAGE_CTX && PAGE_CTX.status !== 'whiteboard' && PAGE_CTX.status !== 'benchmark-demo' && PAGE_CTX.status !== 'whiteboard-demo-lane') return;
      const info = STAGE_INFO[stage];
      if (!info) return;
      document.getElementById('stageModalTitle').textContent = info.title;
      document.getElementById('stageModalSubtitle').textContent = info.subtitle;
      document.getElementById('stageModalBody').innerHTML = info.body;
      document.getElementById('stageModalFooter').innerHTML = info.footer;
      openModal('stageModal');
      // Re-render icons inside modal
      renderIcons(document.getElementById('stageModal'));
    }

    function openModal(id) { document.getElementById(id).classList.add('is-open'); }
    function closeModal(id) { document.getElementById(id).classList.remove('is-open'); }
    document.querySelectorAll('.modal-overlay').forEach(ov => {
      ov.addEventListener('click', e => { if (e.target === ov) ov.classList.remove('is-open'); });
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal('stageModal'); });

    // =====================================================================
    // Page context — resolved ONCE via THE single admission policy (WP3).
    // status:
    //   whiteboard          — the benchmark demo project (library:p01) whose
    //                         lane IS whiteboard: full stage chrome + identity
    //                         routes (the ONE project the solar content owns)
    //   whiteboard-deferred — a real non-demo whiteboard project: identity
    //                         shown, solar stage chrome hidden, explicit
    //                         deferred panel (WP2 honest content ownership)
    //   whiteboard-demo-lane— ?lane=whiteboard with no project: benchmark
    //                         chrome, routes carry lane but no project id
    //   lane-project        — a real non-Whiteboard project: Whiteboard
    //                         chrome hidden, lane entry panel shown
    //   lane-only           — ?lane=<non-whiteboard> with no project
    //   lane-mismatch-redirect — URL lane contradicts the project's lane:
    //                         redirect to the project's own lane entry
    //   unknown-project     — ?project=<unresolvable id>: safe state
    //   ambiguous-identity  — ?project=<legacy id in two families>: safe state
    //                         naming both canonical candidates
    //   unknown-lane        — ?lane=<invalid id>: safe state
    //   benchmark-demo      — no params at all: labelled benchmark demo
    //   no-state            — UxState missing: safe state
    // =====================================================================
    let PAGE_CTX = null;

    function qsGet(name) {
      return new URLSearchParams(window.location.search).get(name);
    }

    function computePageContext() {
      const projectId = qsGet('project');
      const laneParam = qsGet('lane');
      if (!window.UxState || typeof UxState.resolveProjectIdentity !== 'function'
        || typeof UxState.admitProjectToLane !== 'function') {
        return { status: 'no-state', projectId: projectId || '', laneParam: laneParam || '' };
      }
      // WP3: THE one admission policy (this page is lane-agnostic).
      const admission = UxState.admitProjectToLane(null, laneParam, projectId);
      if (admission.decision === 'safe-state') {
        if (admission.reason === 'ambiguous-identity') return { status: 'ambiguous-identity', projectId: projectId, candidates: admission.candidates };
        if (admission.reason === 'unknown-project') return { status: 'unknown-project', projectId: projectId };
        if (admission.reason === 'invalid-lane') return { status: 'unknown-lane', laneParam: laneParam };
        return { status: 'no-state', projectId: projectId || '', laneParam: laneParam || '' };
      }
      if (admission.decision === 'redirect') {
        return { status: 'lane-mismatch-redirect', admission: admission };
      }
      if (admission.reason === 'project') {
        const identity = admission.identity;
        if (identity.lane.id === 'whiteboard') {
          // WP2: solar benchmark content is honest ONLY for the explicitly
          // identified demo project. Every OTHER whiteboard project gets the
          // deferred state — its own stage content is not stored yet.
          return identity.isBenchmarkDemo
            ? { status: 'whiteboard', identity: identity }
            : { status: 'whiteboard-deferred', identity: identity };
        }
        return { status: 'lane-project', identity: identity };
      }
      if (admission.reason === 'lane-only') {
        return admission.lane.id === 'whiteboard'
          ? { status: 'whiteboard-demo-lane', lane: admission.lane }
          : { status: 'lane-only', lane: admission.lane };
      }
      return { status: 'benchmark-demo' };
    }


    // ---- Relative routes (this page lives in ux-02/) ----
    function studioRoute(projectId) {
      return '../drawing-studio.html?lane=whiteboard' + (projectId ? ('&project=' + encodeURIComponent(projectId)) : '');
    }
    function briefRoute(projectId) {
      return '../production-brief.html?lane=whiteboard' + (projectId ? ('&project=' + encodeURIComponent(projectId)) : '');
    }
    function laneEntryRouteFor(laneId, projectId) {
      return '../lane-overview.html?lane=' + encodeURIComponent(laneId) + (projectId ? ('&project=' + encodeURIComponent(projectId)) : '');
    }

    function navigate(url) {
      if (window.App && typeof App.navigate === 'function') { App.navigate(url); return; }
      // Honest in-page failure — no silent behavior, no direct assignment here
      // (the page must remain usable even if the shared shell failed to load).
      if (typeof App !== 'undefined' && typeof App.toast === 'function') {
        App.toast('Navigation shell unavailable — open the link from the library', 'error');
      }
    }

    // ---- Identity-aware studio/brief navigation (FIA-01 hard guard, WP1 canonical ids) ----
    function goStudio() {
      if (!PAGE_CTX) return;
      if (PAGE_CTX.status === 'whiteboard') { navigate(studioRoute(PAGE_CTX.identity.canonicalId)); return; }
      if (PAGE_CTX.status === 'whiteboard-deferred') { navigate(studioRoute(PAGE_CTX.identity.canonicalId)); return; }
      if (PAGE_CTX.status === 'whiteboard-demo-lane') { navigate(studioRoute('')); return; }
      // Hard guard: a non-Whiteboard or unknown context can NEVER open the
      // Whiteboard workspace — route to the lane's own entry state instead.
      if (PAGE_CTX.status === 'lane-project') { goLaneEntry(); return; }
      if (PAGE_CTX.status === 'lane-only') { goLaneEntry(); return; }
      if (typeof App !== 'undefined' && App.toast) App.toast('Select a project in the library first', 'neutral');
    }
    function goBrief() {
      if (!PAGE_CTX) return;
      if (PAGE_CTX.status === 'whiteboard') { navigate(briefRoute(PAGE_CTX.identity.canonicalId)); return; }
      if (PAGE_CTX.status === 'whiteboard-deferred') { navigate(briefRoute(PAGE_CTX.identity.canonicalId)); return; }
      if (PAGE_CTX.status === 'whiteboard-demo-lane') { navigate(briefRoute('')); return; }
      if (PAGE_CTX.status === 'lane-project' || PAGE_CTX.status === 'lane-only') { goLaneEntry(); return; }
      if (typeof App !== 'undefined' && App.toast) App.toast('Select a project in the library first', 'neutral');
    }
    function goLaneEntry() {
      if (!PAGE_CTX) return;
      if (PAGE_CTX.status === 'lane-project') { navigate(laneEntryRouteFor(PAGE_CTX.identity.lane.id, PAGE_CTX.identity.canonicalId)); return; }
      if (PAGE_CTX.status === 'lane-only') { navigate(laneEntryRouteFor(PAGE_CTX.lane.id, '')); return; }
      navigate('production-library.html');
    }

    // ---- Identity reflection (titles, crumbs, badges) ----
    function setIdentityTexts(identity, lane) {
      const name = identity ? identity.name : null;
      const laneLabel = lane ? lane.label : (identity && identity.project ? identity.project.format : '');
      if (name) {
        document.title = 'Ibismuh Cinematic Studio — ' + name;
        const t = document.querySelector('h1');
        if (t) t.textContent = name;
        const crumb = document.querySelector('[data-project-crumb]');
        if (crumb) crumb.textContent = name;
      }
      const badge = document.querySelector('[data-project-lane]');
      if (badge && laneLabel) {
        badge.textContent = laneLabel;
        badge.setAttribute('data-lane', lane ? lane.id : String(laneLabel).toLowerCase());
      }
      const fmt = document.querySelector('[data-project-format]');
      if (fmt && laneLabel) fmt.textContent = laneLabel;
      const res = document.querySelector('[data-project-resolution]');
      const fps = document.querySelector('[data-project-fps]');
      if (lane) {
        if (res) res.textContent = (lane.supportedAspects[0] === '9:16') ? '1080 × 1920' : '1920 × 1080';
        if (fps) fps.textContent = lane.supportedFps[0] + ' fps';
      }
    }

    // ---- WP2 identity chip (canonical id shown for real projects) ----
    function setCanonicalIdChip(identity) {
      const host = document.querySelector('.page');
      if (!host) return;
      let chip = document.getElementById('overviewIdentityChip');
      if (!chip) {
        chip = document.createElement('span');
        chip.id = 'overviewIdentityChip';
        chip.className = 'badge badge--neutral';
        const h1 = host.querySelector('h1');
        if (h1 && h1.parentElement) h1.parentElement.insertBefore(chip, h1.nextSibling);
        else host.insertBefore(chip, host.firstChild);
      }
      chip.textContent = 'Canonical id: ' + identity.canonicalId + (identity.isBenchmarkDemo ? ' · benchmark demo' : ' · content deferred (UX-02-FI-B)');
      chip.setAttribute('data-canonical-id', identity.canonicalId);
    }

    // ---- Safe-state builders (explicit, honest, no benchmark default) ----
    function clearNode(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }

    function buildSafePanel(title, message, extraHint) {
      const wrap = document.createElement('div');
      wrap.className = 'lane-note';
      wrap.setAttribute('data-safe-state', 'true');
      wrap.style.cssText = 'display:flex;flex-direction:column;gap:10px;padding:28px 32px;margin:24px 0;border:1px solid rgba(239,107,115,0.4);background:rgba(239,107,115,0.07);border-radius:14px';
      const h = document.createElement('h2');
      h.textContent = title;
      h.style.cssText = 'font-size:var(--text-xl,20px);color:var(--text)';
      const p = document.createElement('p');
      p.textContent = message;
      p.style.cssText = 'color:var(--text-secondary);line-height:1.6';
      wrap.appendChild(h);
      wrap.appendChild(p);
      if (extraHint) {
        const hint = document.createElement('p');
        hint.textContent = extraHint;
        hint.style.cssText = 'color:var(--text-tertiary);font-size:var(--text-xs)';
        wrap.appendChild(hint);
      }
      const row = document.createElement('div');
      row.className = 'row row--gap-2';
      row.style.marginTop = '6px';
      function actionBtn(label, href, cls) {
        const a = document.createElement('a');
        a.className = 'btn ' + cls;
        a.textContent = label;
        a.href = href;
        return a;
      }
      row.appendChild(actionBtn('Back to projects', 'production-library.html', 'btn--primary'));
      row.appendChild(actionBtn('Go to dashboard', 'refined-dashboard.html', 'btn--secondary'));
      row.appendChild(actionBtn('Create a production', '../create-production.html', 'btn--ghost'));
      wrap.appendChild(row);
      return wrap;
    }

    function renderUnknownProjectState(projectId) {
      const page = document.querySelector('.page') || document.getElementById('main') || document.body;
      clearNode(page);
      page.appendChild(buildSafePanel(
        'Unknown project',
        'No project with the identity "' + projectId + '" exists in this workspace. Nothing was opened — this page never falls back to another project.',
        'Every project card in the library and on the dashboards carries its real identity. If you followed a stale link, reopen the project from the library.'
      ));
      if (typeof App !== 'undefined' && App.toast) App.toast('Unknown project identity "' + projectId + '"', 'error');
    }

    function renderUnknownLaneState(laneParam) {
      const page = document.querySelector('.page') || document.getElementById('main') || document.body;
      clearNode(page);
      page.appendChild(buildSafePanel(
        'Unknown production type',
        '"' + laneParam + '" is not one of the eight canonical production lanes, so no project view can be rendered.',
        'Valid lanes: classic, story, whiteboard, graphics2d, character, slides, advertisement, podcast.'
      ));
      if (typeof App !== 'undefined' && App.toast) App.toast('Unknown production type "' + laneParam + '"', 'error');
    }

    function renderNoStateSafe() {
      const page = document.querySelector('.page') || document.getElementById('main') || document.body;
      clearNode(page);
      page.appendChild(buildSafePanel(
        'Workspace state unavailable',
        'The shared workspace state module failed to load, so project identity cannot be verified. No project content was opened.',
        'Reload the page, or reopen the project from the production library.'
      ));
    }

    // WP2 — deferred state for a REAL whiteboard project that is not the
    // explicitly identified solar benchmark demo. The solar stage chrome is
    // hidden and replaced by an honest panel naming the project and its
    // canonical id; solar content is never shown as this project's own.
    function renderDeferredWhiteboardState(identity) {
      hideWhiteboardChrome();
      setIdentityTexts(identity, identity.lane);
      setCanonicalIdChip(identity);
      const page = document.querySelector('.page') || document.getElementById('main') || document.body;
      const panelHost = document.getElementById('laneEntryPanel') || page;
      if (panelHost) {
        if (panelHost.id === 'laneEntryPanel') { panelHost.hidden = false; clearNode(panelHost); }
        const wrap = document.createElement('div');
        wrap.setAttribute('data-overview-state', 'whiteboard-deferred');
        wrap.style.cssText = 'display:flex;flex-direction:column;gap:10px;padding:24px 28px;margin:16px 0;border:1px solid rgba(118,104,245,0.35);background:rgba(118,104,245,0.06);border-radius:14px';
        const h = document.createElement('h2');
        h.textContent = identity.name + ' — stage content deferred';
        h.style.cssText = 'font-size:var(--text-xl,20px);color:var(--text)';
        const p = document.createElement('p');
        p.textContent = '"' + identity.name + '" is a registered ' + identity.lane.label + ' project (canonical id ' + identity.canonicalId + '). This prototype does not yet store per-project stage content, so no storyboard, scene list or render history can be shown for it yet.';
        p.style.cssText = 'color:var(--text-secondary);line-height:1.6';
        const note = document.createElement('p');
        note.textContent = 'The solar-power storyboard this page used to display for every whiteboard project belongs exclusively to the explicitly identified benchmark demo (library:p01) and is never presented as another project\'s own content. Per-project content arrives with the persisted project store (UX-02-FI-B).';
        note.style.cssText = 'color:var(--text-tertiary);font-size:var(--text-xs);line-height:1.5';
        const row = document.createElement('div');
        row.className = 'row row--gap-2';
        const studioBtn = document.createElement('a');
        studioBtn.className = 'btn btn--primary';
        studioBtn.textContent = 'Open the drawing studio for this project';
        studioBtn.href = '../drawing-studio.html?lane=whiteboard&project=' + encodeURIComponent(identity.canonicalId);
        const back = document.createElement('a');
        back.className = 'btn btn--secondary';
        back.textContent = 'Back to projects';
        back.href = 'production-library.html';
        row.appendChild(studioBtn);
        row.appendChild(back);
        wrap.appendChild(h);
        wrap.appendChild(p);
        wrap.appendChild(note);
        wrap.appendChild(row);
        panelHost.appendChild(wrap);
      }
    }

    // Safe state for an AMBIGUOUS legacy id — names both canonical candidates.
    function renderAmbiguousState(projectId, candidates) {
      const page = document.querySelector('.page') || document.getElementById('main') || document.body;
      clearNode(page);
      const names = (candidates || []).map(function (c) { return c.canonicalId + ' — ' + c.name + ' (' + c.laneLabel + ')'; }).join(' · ');
      const panel = buildSafePanel(
        'Ambiguous legacy project reference "' + projectId + '"',
        'This legacy id exists in more than one project family, so the page refuses to guess which production you meant: ' + names + '.',
        'Reopen the project from the production library — every card there links the globally unique canonical id.'
      );
      panel.setAttribute('data-safe-state', 'ambiguous-identity');
      page.appendChild(panel);
      if (typeof App !== 'undefined' && App.toast) App.toast('Ambiguous legacy project id "' + projectId + '"', 'error');
    }


    // ---- Lane entry panel (non-Whiteboard projects) ----
    function hideWhiteboardChrome() {
      document.querySelectorAll('[data-whiteboard-chrome]').forEach(el => { el.hidden = true; el.style.display = 'none'; });
      document.querySelectorAll('[data-studio-nav], [data-studio-nav-child], [data-brief-nav], [data-brief-nav-child]').forEach(el => {
        el.hidden = true;
        el.style.display = 'none';
      });
      document.querySelectorAll('[data-ai-whiteboard-section]').forEach(el => { el.hidden = true; el.style.display = 'none'; });
      const stageBadge = document.getElementById('stageBadge');
      if (stageBadge) { stageBadge.hidden = true; stageBadge.style.display = 'none'; }
    }

    function buildLaneEntryPanel(lane, identity) {
      const panel = document.createElement('div');
      panel.className = 'lane-note';
      panel.setAttribute('data-lane-entry-panel', 'true');
      panel.style.cssText = 'display:flex;flex-direction:column;gap:12px;padding:24px 28px;border:1px solid rgba(118,104,245,0.35);background:rgba(118,104,245,0.06);border-radius:14px';

      const head = document.createElement('h2');
      head.textContent = (identity ? identity.name + ' — ' : '') + lane.label + ' workspace';
      head.style.cssText = 'font-size:var(--text-xl,20px);color:var(--text)';
      panel.appendChild(head);

      const desc = document.createElement('p');
      desc.textContent = lane.description;
      desc.style.cssText = 'color:var(--text-secondary);line-height:1.6';
      panel.appendChild(desc);

      const facts = document.createElement('ul');
      facts.style.cssText = 'list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:6px;color:var(--text-secondary);font-size:var(--text-xs)';
      function fact(k, v) {
        const li = document.createElement('li');
        const kEl = document.createElement('strong');
        kEl.textContent = k + ': ';
        kEl.style.color = 'var(--text)';
        li.appendChild(kEl);
        li.appendChild(document.createTextNode(v));
        facts.appendChild(li);
      }
      fact('Production lane', lane.label + ' (' + lane.id + ')');
      fact('Render mode', lane.renderMode);
      fact('Native workspace', lane.workspace);
      fact('Aspect ratios', lane.supportedAspects.join(', '));
      fact('Frame rates', lane.supportedFps.join(', ') + ' fps');
      panel.appendChild(facts);

      const note = document.createElement('p');
      note.textContent = 'The dedicated ' + lane.label + ' editor arrives in a later milestone (UX-07). This page shows no Whiteboard stage content for this project — its stage list is the Whiteboard benchmark only.';
      note.style.cssText = 'color:var(--text-tertiary);font-size:var(--text-xs);line-height:1.5';
      panel.appendChild(note);

      const row = document.createElement('div');
      row.className = 'row row--gap-2';
      const cta = document.createElement('button');
      cta.className = 'btn btn--primary';
      cta.textContent = 'Open ' + lane.label + ' entry state';
      cta.addEventListener('click', () => goLaneEntry());
      const back = document.createElement('a');
      back.className = 'btn btn--secondary';
      back.textContent = 'Back to projects';
      back.href = 'production-library.html';
      row.appendChild(cta);
      row.appendChild(back);
      panel.appendChild(row);
      return panel;
    }

    function renderLaneProjectState(lane, identity) {
      hideWhiteboardChrome();
      setIdentityTexts(identity, lane);
      if (identity) setCanonicalIdChip(identity);
      const panelHost = document.getElementById('laneEntryPanel');
      if (panelHost) {
        panelHost.hidden = false;
        clearNode(panelHost);
        panelHost.appendChild(buildLaneEntryPanel(lane, identity));
      }
      // Hero actions: replace the hidden Resume button with the lane CTA.
      const actions = document.querySelector('.project-hero__actions');
      if (actions) {
        const laneCta = document.createElement('button');
        laneCta.className = 'btn btn--primary btn--lg';
        laneCta.setAttribute('data-lane-cta', 'true');
        laneCta.textContent = 'Open ' + lane.label + ' entry state';
        laneCta.addEventListener('click', () => goLaneEntry());
        actions.insertBefore(laneCta, actions.firstChild);
      }
    }

    function renderBenchmarkDemoNotice() {
      const page = document.querySelector('.page');
      if (!page) return;
      const note = document.createElement('div');
      note.className = 'lane-note';
      note.setAttribute('data-demo-notice', 'true');
      note.style.cssText = 'display:flex;gap:10px;align-items:flex-start;padding:12px 16px;margin:0 0 16px;border:1px solid rgba(150,156,171,0.35);background:rgba(150,156,171,0.08);border-radius:12px;font-size:13px;color:var(--text-secondary)';
      note.innerHTML = '<i data-lucide="info" data-size="16" style="color:var(--text-tertiary);flex:0 0 auto"></i><span><strong style="color:var(--text)">Benchmark demo.</strong> No project identity was passed — the content below is the static Whiteboard benchmark, not a live project. Open a project from the library or the dashboards to see its real identity.</span>';
      page.insertBefore(note, page.firstChild);
      if (typeof renderIcons === 'function') renderIcons(note);
    }

    // ---- Approve storyboard revision (Whiteboard context only) ----
    function approveRevision() {
      if (PAGE_CTX && PAGE_CTX.status !== 'whiteboard' && PAGE_CTX.status !== 'benchmark-demo' && PAGE_CTX.status !== 'whiteboard-demo-lane') return;
      App.toast('Storyboard revision approved — Scene 3 unblocked', 'success');
      const card = document.querySelector('[data-stage="storyboard"]');
      if (card) {
        card.classList.remove('is-outdated');
        card.classList.add('is-done');
        const icon = card.querySelector('.stage-card__icon');
        icon.style.background = 'var(--success-tint)';
        icon.style.color = 'var(--success)';
        // Update badges
        const badges = card.querySelectorAll('.badge');
        badges[0].className = 'badge badge--success';
        badges[0].innerHTML = '<i data-lucide="check" data-size="12"></i> Done';
        if (badges[1]) badges[1].remove();
        renderIcons(card);
        // Update next-action chip
        card.querySelector('.stage-card__next').innerHTML = '<i data-lucide="check" data-size="13"></i> Approved and synced downstream.';
      }
      // Update the next-action card — resume carries the REAL project id.
      const na = document.querySelector('.next-action');
      if (na) {
        na.innerHTML = `
          <div class="next-action__label">Next</div>
          <div class="next-action__title">Continue drawing Scene 3 — Charge controller</div>
          <div class="next-action__desc">Scene 2 storyboard is approved. Open the drawing studio to continue Scene 3 illustrations.</div>
          <div class="row row--gap-2" style="margin-top:6px">
            <button class="btn btn--primary btn--sm" id="resumeDrawingBtn"><i data-lucide="play" data-size="12"></i> Resume drawing</button>
          </div>`;
        renderIcons(na);
        const btn = na.querySelector('#resumeDrawingBtn');
        if (btn) btn.addEventListener('click', () => goStudio());
      }
    }

    // === Retry failed render ===
    function retryFailedRender() {
      App.toast('Render requeued — restarting at frame 312', 'success');
      const card = document.querySelector('[data-stage="render"]');
      if (!card) return;
      const rows = card.querySelectorAll('.stage-render-row');
      if (rows[2]) {
        rows[2].innerHTML = '<span class="status-dot status-dot--success"></span><strong style="color:var(--text)">Scene 5 preview</strong><span class="mono">720p</span><span class="mono">8%</span>';
      }
      // Update the failed badge count
      const errBadge = card.querySelector('.badge--error');
      if (errBadge) errBadge.remove();
    }

    // === Scene pills — identity-aware (capture phase beats card handlers) ===
    // The old handler defaulted an unknown project to 'p01' (the solar
    // benchmark) — that fallback is GONE. Unknown identities get an explicit
    // refusal, non-Whiteboard contexts go to their own lane entry state.
    document.addEventListener('click', e => {
      const pill = e.target.closest('.scene-pill');
      if (!pill) return;
      e.stopPropagation();
      if (!PAGE_CTX) return;
      if (PAGE_CTX.status === 'whiteboard') { goStudio(); return; }
      if (PAGE_CTX.status === 'lane-project' || PAGE_CTX.status === 'lane-only') { goLaneEntry(); return; }
      if (PAGE_CTX.status === 'benchmark-demo' || PAGE_CTX.status === 'whiteboard-demo-lane') {
        if (typeof App !== 'undefined' && App.toast) App.toast('Benchmark demo — open a real project to continue', 'neutral');
      }
    }, true);

    // === Studio / brief entry points — identity-aware (FIA-01) ===
    // Markup carries data attributes only; the destination is computed from
    // the resolved context so navigation can never outrun identity.
    document.addEventListener('click', e => {
      if (e.target.closest('[data-studio-nav-child]')) { e.preventDefault(); goStudio(); return; }
      if (e.target.closest('[data-studio-nav]')) { e.preventDefault(); goStudio(); return; }
      if (e.target.closest('[data-brief-nav-child]')) { e.preventDefault(); goBrief(); return; }
      if (e.target.closest('[data-brief-nav]')) { e.preventDefault(); goBrief(); return; }
    });

    // === Boot ===
    function applyProjectIdentity() {
      PAGE_CTX = computePageContext();
      switch (PAGE_CTX.status) {
        case 'no-state':
          renderNoStateSafe();
          break;
        case 'unknown-project':
          renderUnknownProjectState(PAGE_CTX.projectId);
          break;
        case 'ambiguous-identity':
          renderAmbiguousState(PAGE_CTX.projectId, PAGE_CTX.candidates);
          break;
        case 'unknown-lane':
          renderUnknownLaneState(PAGE_CTX.laneParam);
          break;
        case 'lane-mismatch-redirect':
          (function () {
            const adm = PAGE_CTX.admission;
            if (adm.identity) setIdentityTexts(adm.identity, adm.identity.lane);
            if (typeof App !== 'undefined' && App.toast) App.toast('Link lane contradicts the project — opening its own lane', 'neutral');
            navigate(adm.redirectRoute);
          })();
          break;
        case 'whiteboard':
          setIdentityTexts(PAGE_CTX.identity, PAGE_CTX.identity.lane);
          setCanonicalIdChip(PAGE_CTX.identity);
          break;
        case 'whiteboard-deferred':
          renderDeferredWhiteboardState(PAGE_CTX.identity);
          break;
        case 'whiteboard-demo-lane':
          setIdentityTexts(null, PAGE_CTX.lane);
          renderBenchmarkDemoNotice();
          break;
        case 'lane-project':
          renderLaneProjectState(PAGE_CTX.identity.lane, PAGE_CTX.identity);
          break;
        case 'lane-only':
          renderLaneProjectState(PAGE_CTX.lane, null);
          break;
        default: // benchmark-demo
          renderBenchmarkDemoNotice();
          break;
      }
    }
    applyProjectIdentity();

    // Export functions called via HTML onclick handlers
    // (explicit module interface — targeted, not indiscriminate)
    globalThis.openStageModal = openStageModal;
    globalThis.approveRevision = approveRevision;
    globalThis.retryFailedRender = retryFailedRender;
    globalThis.applyProjectIdentity = applyProjectIdentity;
    globalThis.goStudio = goStudio;
    globalThis.goBrief = goBrief;
    globalThis.goLaneEntry = goLaneEntry;
