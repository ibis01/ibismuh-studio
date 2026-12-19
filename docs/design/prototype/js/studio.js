/* ==========================================================================
   Drawing Studio — interactions
   Implements every interaction required by spec §6.
   All data is mock. No real generation or rendering.

   UX-02-FI-A-R (FIA-04) — identity gate. The Whiteboard workspace validates
   the project identity BEFORE the editor boots:
   - a non-Whiteboard lane or project param never opens this workspace — it
     is redirected to the lane's own entry state;
   - an unresolvable project id gets an explicit unknown-identity state (the
     benchmark content is never presented as a real project);
   - a valid Whiteboard identity (shared p1..p14, library p01..p14, or a
     pending p_* creation) boots the editor with a visible identity chip;
   - no params at all stays the labelled benchmark demo.
   Resolution rides the ONE authoritative resolver (UxState), so the identity
   minted at creation and carried through the brief arrives intact here.
   ========================================================================== */

/* ---------- Identity gate (FIA-04) — runs before Studio.init() ---------- */
(function () {
  'use strict';

  function qsGet(name) {
    return new URLSearchParams(window.location.search).get(name);
  }
  function navigate(url) {
    if (window.App && typeof App.navigate === 'function') { App.navigate(url); return true; }
    return false;
  }

  function setIdentityChip(text, isError) {
    const header = document.querySelector('.header');
    if (!header) return;
    let chip = document.getElementById('studioIdentityChip');
    if (!chip) {
      chip = document.createElement('span');
      chip.id = 'studioIdentityChip';
      const spacer = header.querySelector('.header__spacer');
      if (spacer && spacer.nextSibling) header.insertBefore(chip, spacer.nextSibling);
      else header.appendChild(chip);
    }
    chip.className = 'badge ' + (isError ? 'badge--error' : 'badge--neutral');
    chip.textContent = text;
    chip.setAttribute('data-studio-identity', isError ? 'error' : 'ok');
  }

  // Explicit safe state for an unresolvable project id. The editor content is
  // NOT initialized — the benchmark must never masquerade as a real project.
  function renderUnknownIdentityState(projectId) {
    stripBenchmarkChrome('');
    const main = document.getElementById('main') || document.body;
    if (main) {
      while (main.firstChild) main.removeChild(main.firstChild);
      const page = document.createElement('div');
      page.style.cssText = 'display:flex;align-items:center;justify-content:center;min-height:70vh;padding:32px';
      const panel = document.createElement('div');
      panel.setAttribute('data-studio-safe-state', 'unknown-project');
      panel.style.cssText = 'max-width:560px;display:flex;flex-direction:column;gap:12px;padding:32px;border:1px solid rgba(239,107,115,0.4);background:var(--surface,#151821);border-radius:14px';
      const h = document.createElement('h2');
      h.textContent = 'Unknown project identity';
      h.style.color = 'var(--text)';
      const p = document.createElement('p');
      p.textContent = 'No project with the identity "' + projectId + '" exists in this workspace, so the Whiteboard workspace was not opened. It never falls back to another project.';
      p.style.color = 'var(--text-secondary)';
      const hint = document.createElement('p');
      hint.textContent = 'Reopen the project from the production library, or start a new production from the Create page.';
      hint.style.color = 'var(--text-tertiary)';
      const row = document.createElement('div');
      row.className = 'row row--gap-2';
      const toLibrary = document.createElement('a');
      toLibrary.className = 'btn btn--primary';
      toLibrary.textContent = 'Open the library';
      toLibrary.href = 'ux-02/production-library.html';
      const toCreate = document.createElement('a');
      toCreate.className = 'btn btn--secondary';
      toCreate.textContent = 'Create a production';
      toCreate.href = 'create-production.html';
      row.appendChild(toLibrary);
      row.appendChild(toCreate);
      panel.appendChild(h);
      panel.appendChild(p);
      panel.appendChild(hint);
      panel.appendChild(row);
      page.appendChild(panel);
      main.appendChild(page);
    }
    setIdentityChip('Unknown project "' + projectId + '" — workspace blocked', true);
    if (window.App && typeof App.toast === 'function') App.toast('Unknown project identity "' + projectId + '"', 'error');
  }

  // Safe state for an AMBIGUOUS legacy id (p10..p14 exist in two families).
  // The workspace refuses to guess and names both canonical candidates.
  function renderAmbiguousIdentityState(projectId, candidates) {
    stripBenchmarkChrome('');
    const names = (candidates || []).map(function (c) { return c.canonicalId + ' — ' + c.name + ' (' + c.laneLabel + ')'; }).join(' · ');
    const main = document.getElementById('main') || document.body;
    if (main) {
      while (main.firstChild) main.removeChild(main.firstChild);
      const page = document.createElement('div');
      page.style.cssText = 'display:flex;align-items:center;justify-content:center;min-height:70vh;padding:32px';
      const panel = document.createElement('div');
      panel.setAttribute('data-studio-safe-state', 'ambiguous-identity');
      panel.style.cssText = 'max-width:640px;display:flex;flex-direction:column;gap:12px;padding:32px;border:1px solid rgba(240,180,91,0.45);background:var(--surface,#151821);border-radius:14px';
      const h = document.createElement('h2');
      h.textContent = 'Ambiguous legacy project reference';
      h.style.color = 'var(--text)';
      const p = document.createElement('p');
      p.textContent = 'The id "' + projectId + '" exists in more than one project family, so the Whiteboard workspace refused to guess which production you meant: ' + names + '.';
      p.style.color = 'var(--text-secondary)';
      const hint = document.createElement('p');
      hint.textContent = 'Reopen the project from the production library — every card there links the globally unique canonical id.';
      hint.style.color = 'var(--text-tertiary)';
      const row = document.createElement('div');
      row.className = 'row row--gap-2';
      const toLibrary = document.createElement('a');
      toLibrary.className = 'btn btn--primary';
      toLibrary.textContent = 'Open the library';
      toLibrary.href = 'ux-02/production-library.html';
      row.appendChild(toLibrary);
      panel.appendChild(h);
      panel.appendChild(p);
      panel.appendChild(hint);
      panel.appendChild(row);
      page.appendChild(panel);
      main.appendChild(page);
    }
    setIdentityChip('Ambiguous project id "' + projectId + '" — workspace blocked', true);
    if (window.App && typeof App.toast === 'function') App.toast('Ambiguous legacy project id "' + projectId + '"', 'error');
  }

  // WP2 — honest deferred editor state. A real Whiteboard project that is
  // NOT the explicitly identified solar benchmark demo has NO stored scene
  // content in this prototype (the persisted project store is UX-02-FI-B).
  // The solar benchmark editor is never presented as that project's own
  // content: the workspace is replaced by an explicit deferred panel that
  // still names the project and its canonical id.
  function renderDeferredProjectState(identity) {
    stripBenchmarkChrome(identity.name);
    const main = document.getElementById('main') || document.body;
    if (main) {
      while (main.firstChild) main.removeChild(main.firstChild);
      const page = document.createElement('div');
      page.style.cssText = 'display:flex;align-items:center;justify-content:center;min-height:70vh;padding:32px';
      const panel = document.createElement('div');
      panel.setAttribute('data-studio-state', 'deferred-project');
      panel.style.cssText = 'max-width:620px;display:flex;flex-direction:column;gap:12px;padding:32px;border:1px solid rgba(118,104,245,0.4);background:var(--surface,#151821);border-radius:14px';
      const h = document.createElement('h2');
      h.textContent = identity.name + ' — workspace content deferred';
      h.style.color = 'var(--text)';
      const p = document.createElement('p');
      p.textContent = '"' + identity.name + '" is a registered ' + identity.lane.label + ' project (canonical id ' + identity.canonicalId + '). This project has no stored scenes yet, so there is nothing to draw yet.';
      p.style.color = 'var(--text-secondary)';
      const note = document.createElement('p');
      note.textContent = 'The solar-panel storyboard this workspace used to show for every project belongs exclusively to the explicitly identified benchmark demo (library:p01) — it is never presented as another project\'s own content. Scenes you create below persist to THIS project only.';
      note.style.color = 'var(--text-tertiary)';
      const row = document.createElement('div');
      row.className = 'row row--gap-2';
      // UX-02-FI-R3 (WP5): the persisted store exists NOW — a fresh user
      // project can seed its own first scene (never the benchmark art) and
      // enter the editor through the same identity gate.
      if (window.UxState && typeof UxState.mutateProductionState === 'function') {
        const start = document.createElement('button');
        start.className = 'btn btn--primary';
        start.setAttribute('data-action', 'seed-first-scene');
        start.textContent = 'Start drawing — create the first scene';
        start.addEventListener('click', () => {
          const st = UxState.mutateProductionState(identity.canonicalId, (draft) => {
            if (draft.scenes && draft.scenes.length > 0) return false; // veto — scenes already exist
            draft.scenes = [{
              id: 'scene-1', title: 'Scene 1', durationMs: 8000,
              bg: '#0B0D12', accent: '#7568F5',
              objects: [{ id: 'obj-starter', name: 'Starter text', type: 'text', x: 40, y: 120, w: 360, h: 48, text: 'Your production starts here', durationMs: 2000, drawOrder: 0, visible: true, rotation: 0, opacity: 1 }],
              narration: ''
            }];
            return true;
          });
          if (st && Array.isArray(st.scenes) && st.scenes.length > 0) {
            window.location.reload(); // the identity gate boots the editor with the project's own scenes
          } else {
            App.toast('Could not create the first scene — try again', 'error');
          }
        });
        row.appendChild(start);
      }
      const toOverview = document.createElement('a');
      toOverview.className = 'btn btn--primary';
      toOverview.textContent = 'Open the project overview';
      toOverview.href = 'ux-02/project-overview.html?lane=whiteboard&project=' + encodeURIComponent(identity.canonicalId);
      const toLibrary = document.createElement('a');
      toLibrary.className = 'btn btn--secondary';
      toLibrary.textContent = 'Open the library';
      toLibrary.href = 'ux-02/production-library.html';
      row.appendChild(toOverview);
      row.appendChild(toLibrary);
      panel.appendChild(h);
      panel.appendChild(p);
      panel.appendChild(note);
      panel.appendChild(row);
      page.appendChild(panel);
      main.appendChild(page);
    }
    setIdentityChip('Project: ' + identity.name + ' · ' + identity.canonicalId + ' · content deferred', false);
  }

  // Non-demo contexts must not keep ANY solar benchmark chrome outside the
  // cleared workspace either: the header crumb and every modal carry solar
  // fixture text (WP2 — honest content ownership).
  // UX-02-FI-R3: fixture captions that must be neutralized in EVERY
  // non-benchmark workspace — the visible selection caption and the canvas
  // aria label carry the solar fixture by default.
  function neutralizeFixtureCaptions() {
    const selName = document.querySelector('.selection-info strong');
    if (selName) selName.textContent = 'Nothing selected';
    const selMeta = document.querySelector('.selection-info .mono');
    if (selMeta) selMeta.textContent = 'Select an object to inspect its draw stats';
    const board = document.getElementById('board');
    if (board) board.setAttribute('aria-label', 'Whiteboard canvas');
  }

  function stripBenchmarkChrome(identityName) {
    const crumb = document.querySelector('.header__crumb strong');
    if (crumb) crumb.textContent = identityName || '';
    document.querySelectorAll('.modal-overlay').forEach(function (m) { m.remove(); });
    neutralizeFixtureCaptions();
  }

  function validateStudioIdentity() {
    const laneParam = qsGet('lane');
    const projectParam = (qsGet('project') || '').trim();

    // WP3: shared state missing. A project-specific request is NEVER
    // silently initialized as the benchmark demo; only a param-less direct
    // visit keeps the labelled degraded demo.
    if (!window.UxState || typeof UxState.admitProjectToLane !== 'function') {
      if (projectParam) {
        renderUnknownIdentityState(projectParam + ' (workspace state unavailable — identity could not be verified)');
        return false;
      }
      setIdentityChip('Workspace state unavailable — benchmark demo', true);
      return true;
    }

    // WP3: THE one admission policy (page lane = whiteboard).
    const admission = UxState.admitProjectToLane('whiteboard', laneParam, projectParam);

    if (admission.decision === 'redirect') {
      if (admission.identity) {
        setIdentityChip('Redirecting — "' + admission.identity.name + '" is a ' + admission.identity.lane.label + ' project', true);
      } else if (admission.lane) {
        setIdentityChip('Redirecting — ' + admission.lane.id + ' does not use this workspace', true);
      }
      navigate(admission.redirectRoute);
      return false;
    }

    if (admission.decision === 'safe-state') {
      if (admission.reason === 'ambiguous-identity') {
        renderAmbiguousIdentityState(projectParam, admission.candidates);
      } else if (admission.reason === 'invalid-lane') {
        renderUnknownIdentityState(laneParam + ' (not a valid production lane)');
      } else if (admission.reason === 'no-state') {
        renderUnknownIdentityState(projectParam + ' (workspace state unavailable)');
      } else {
        renderUnknownIdentityState(projectParam);
      }
      return false;
    }

    if (admission.reason === 'project') {
      const identity = admission.identity;
      if (identity.isBenchmarkDemo) {
        // The ONE project whose benchmark content is honest here.
        setIdentityChip('Project: ' + identity.name + ' · ' + identity.canonicalId + ' · ' + identity.lane.label, false);
        return true;
      }
      // UX-02-FI-R3 (WP5): a persisted user/draft project WITH stored scene
      // content boots the editor with ITS OWN scenes — never the benchmark
      // art, never a different project's content. Projects without stored
      // scenes keep the honest deferred state below.
      const storable = (identity.family === 'user' || identity.family === 'draft');
      if (storable && window.UxState && typeof UxState.productionStateFor === 'function') {
        const st = UxState.productionStateFor(identity.canonicalId);
        if (st && Array.isArray(st.scenes) && st.scenes.length > 0) {
          globalThis.__uxStudioProject = { canonicalId: identity.canonicalId, name: identity.name, family: identity.family };
          // The editor boots with the project's OWN scenes — the solar
          // fixture captions must still be neutralized (never presented
          // as this project's content).
          neutralizeFixtureCaptions();
          setIdentityChip('Project: ' + identity.name + ' · ' + identity.canonicalId + ' · ' + identity.lane.label, false);
          return true;
        }
      }
      renderDeferredProjectState(identity);
      return false;
    }

    if (admission.reason === 'lane-only') {
      setIdentityChip('Benchmark demo — ' + admission.lane.label + ' lane entry, no project identity', false);
      return true;
    }

    // benchmark-demo
    setIdentityChip('Benchmark demo — no project identity', false);
    return true;
  }

  document.addEventListener('DOMContentLoaded', () => {
    // FIA-04: identity FIRST, editor second. When the gate fails (or the page
    // is redirecting) the studio is never initialized.
    const allowed = validateStudioIdentity();
    if (!allowed) return;
    Studio.init();
  });

  // Explicit module interface for tests / HTML handlers.
  globalThis.validateStudioIdentity = validateStudioIdentity;
})();

const Studio = {
  state: {
    playing: false,
    timelineMode: 'guided',
    selectedScene: 2,
    selectedObject: 'panel',
    inspectorTab: 'drawing',
    leftTab: 'scenes',
    zoom: 68,
    cameraFrame: true,
    safeArea: false,
    outdatedShown: true,
  },

  init() {
    this.bindToolbar();
    this.bindStageNav();
    this.bindSceneList();
    this.bindHierarchy();
    this.bindLeftTabs();
    this.bindInspector();
    this.bindCanvas();
    this.bindTimeline();
    this.bindPathEditor();
    this.bindKeyboard();
  },

  /* ---------- Toolbar ---------- */
  bindToolbar() {
    const play = document.getElementById('playBtn');
    if (play) {
      play.addEventListener('click', () => {
        this.state.playing = !this.state.playing;
        play.innerHTML = lucide(this.state.playing ? 'pause' : 'play', 18);
        play.classList.toggle('is-active', this.state.playing);
        App.toast(this.state.playing ? 'Playback started (mock)' : 'Paused', 'neutral');
      });
    }
    const undo = document.getElementById('undoBtn');
    const redo = document.getElementById('redoBtn');
    if (undo) undo.addEventListener('click', () => App.toast('Undo (mock)', 'neutral'));
    if (redo) redo.addEventListener('click', () => App.toast('Redo (mock)', 'neutral'));
    const ai = document.getElementById('aiBtn');
    if (ai) ai.addEventListener('click', () => this.openModal());
  },

  /* ---------- Stage navigation ---------- */
  bindStageNav() {
    document.querySelectorAll('.stage').forEach(stage => {
      stage.addEventListener('click', () => {
        const name = stage.querySelector('.stage__name').textContent;
        const stageId = stage.getAttribute('data-stage');
        if (stage.classList.contains('is-active')) return;
        if (stage.classList.contains('is-done')) {
          App.toast(`Jumped to ${name} (review mode)`, 'neutral');
        } else {
          // Out-of-order — show unsupported-state if downstream of Drawing
          if (['camera', 'voice', 'audio', 'export'].includes(stageId)) {
            this.showStageUnsupported(name);
          } else {
            App.toast(`${name} stage — not yet started`, 'neutral');
          }
        }
      });
    });
  },

  showStageUnsupported(name) {
    document.getElementById('unsupportedTitle').textContent = `${name} stage is not yet wired`;
    const body = document.querySelector('#unsupportedModal .modal__body');
    body.innerHTML = `
      <p class="text-body text-secondary" style="margin-bottom:var(--sp-3)">The current project is still in the <strong>Drawing</strong> stage. The <strong>${name}</strong> stage will become available once drawing for all 6 scenes is approved. You can still preview individual scenes from the timeline.</p>
      <div class="unsupported">
        <i data-lucide="info" data-size="16" class="unsupported__icon"></i>
        <div>
          <div class="unsupported__title">Capability status</div>
          <div class="unsupported__desc">Stage gating is <strong>Supported</strong> in the engine. The ${name} workflow itself is <strong>Partially supported</strong> — see the capability matrix.</div>
        </div>
      </div>`;
    renderIcons(document.getElementById('unsupportedModal'));
    this.openUnsupportedModal();
  },

  /* ---------- Scene list ---------- */
  bindSceneList() {
    document.querySelectorAll('.scene-item').forEach(item => {
      item.addEventListener('click', () => {
        document.querySelectorAll('.scene-item').forEach(i => i.classList.remove('is-active'));
        item.classList.add('is-active');
        this.state.selectedScene = +item.getAttribute('data-scene');
        const name = item.querySelector('strong').textContent;
        App.toast(`Selected scene: ${name}`, 'neutral');
      });
    });
  },

  /* ---------- Object hierarchy ---------- */
  bindHierarchy() {
    document.querySelectorAll('.tree-item').forEach(tree => {
      const row = tree.querySelector('.tree-item__row');
      if (row && tree.classList.contains('tree-item--root')) {
        row.addEventListener('click', (e) => {
          tree.classList.toggle('is-expanded');
          const chev = row.querySelector('.tree-chev');
          if (chev) chev.setAttribute('data-lucide', tree.classList.contains('is-expanded') ? 'chevron-down' : 'chevron-right');
          renderIcons(tree);
          e.stopPropagation();
        });
      }
    });
    document.querySelectorAll('.tree-item__row').forEach(row => {
      if (row.closest('.tree-item--root > .tree-item__row')) return;
      row.addEventListener('click', (e) => {
        document.querySelectorAll('.tree-item__row').forEach(r => r.classList.remove('is-selected'));
        row.classList.add('is-selected');
        const item = row.closest('.tree-item');
        this.state.selectedObject = item.getAttribute('data-obj') || this.state.selectedObject;
        const name = row.querySelector('span').textContent;
        // Update inspector head
        const head = document.querySelector('.inspector__head strong');
        if (head) head.textContent = name;
        App.toast(`Selected: ${name}`, 'neutral');
        e.stopPropagation();
      });
    });
  },

  /* ---------- Left panel tabs ---------- */
  bindLeftTabs() {
    document.querySelectorAll('.lp-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.lp-tab').forEach(t => t.classList.remove('is-active'));
        tab.classList.add('is-active');
        const target = tab.getAttribute('data-lp-tab');
        this.state.leftTab = target;
        document.querySelectorAll('.lp-pane').forEach(p => {
          p.hidden = p.getAttribute('data-lp-pane') !== target;
        });
      });
    });
  },

  /* ---------- Inspector tabs ---------- */
  bindInspector() {
    document.querySelectorAll('.insp-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.insp-tab').forEach(t => t.classList.remove('is-active'));
        tab.classList.add('is-active');
        const target = tab.getAttribute('data-insp-tab');
        this.state.inspectorTab = target;
        document.querySelectorAll('.insp-pane').forEach(p => {
          // UX-02-FI-R3 FIX: the panes carry data-insp-PANE (the old read of
          // data-insp-tab was always null, so switching tabs hid EVERY pane
          // and made Transform/Appearance controls unreachable).
          p.hidden = p.getAttribute('data-insp-pane') !== target;
        });
      });
    });
    // Color swatches
    document.querySelectorAll('.color-swatch:not(.color-swatch--add)').forEach(sw => {
      sw.addEventListener('click', () => {
        document.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('is-active'));
        sw.classList.add('is-active');
      });
    });
    // AI suggestion apply/dismiss
    document.querySelectorAll('.insp-ai__item .btn--ghost').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.textContent.trim() === 'Apply') {
          btn.textContent = 'Applied';
          btn.classList.remove('btn--ghost');
          btn.classList.add('btn--secondary');
          btn.disabled = true;
          App.toast('Suggestion applied (mock)', 'success');
        } else {
          btn.closest('.insp-ai__item').remove();
          App.toast('Suggestion dismissed', 'neutral');
        }
      });
    });
    // AI correction
    const correct = document.getElementById('aiCorrectBtn');
    if (correct) correct.addEventListener('click', () => this.openModal());
  },

  /* ---------- Canvas ---------- */
  bindCanvas() {
    const safe = document.getElementById('safeAreaBtn');
    const safeArea = document.getElementById('safeArea');
    if (safe && safeArea) {
      safe.addEventListener('click', () => {
        this.state.safeArea = !this.state.safeArea;
        safeArea.hidden = !this.state.safeArea;
        safe.classList.toggle('is-active', this.state.safeArea);
      });
    }
    const cam = document.getElementById('cameraFrameBtn');
    const camFrame = document.getElementById('cameraFrame');
    if (cam && camFrame) {
      cam.classList.add('is-active');
      cam.addEventListener('click', () => {
        this.state.cameraFrame = !this.state.cameraFrame;
        camFrame.style.display = this.state.cameraFrame ? '' : 'none';
        cam.classList.toggle('is-active', this.state.cameraFrame);
      });
    }
    // Zoom controls
    const zoomDisp = document.getElementById('zoomDisplay');
    const updateZoom = (delta) => {
      this.state.zoom = Math.max(25, Math.min(200, this.state.zoom + delta));
      if (zoomDisp) zoomDisp.textContent = this.state.zoom + '%';
      const inner = document.getElementById('canvasInner');
      if (inner) inner.style.transform = `scale(${this.state.zoom / 100})`;
    };
    document.querySelectorAll('.canvas-toolbar__group .tool-btn').forEach(btn => {
      const tip = btn.getAttribute('data-tip') || '';
      if (tip.includes('Zoom in')) btn.addEventListener('click', () => updateZoom(10));
      if (tip.includes('Zoom out')) btn.addEventListener('click', () => updateZoom(-10));
      if (tip.includes('Fit')) btn.addEventListener('click', () => {
        this.state.zoom = 68;
        updateZoom(0);
        App.toast('Fit to view', 'neutral');
      });
    });
    // Path correction button (canvas footer)
    const pathBtn = document.getElementById('pathCorrectBtn');
    if (pathBtn) pathBtn.addEventListener('click', () => this.openPathEditor());
    const pathEdit = document.getElementById('pathEditBtn');
    if (pathEdit) pathEdit.addEventListener('click', () => this.openPathEditor());
  },

  /* ---------- Timeline ---------- */
  bindTimeline() {
    // Mode toggle (guided ↔ advanced)
    const modeBtns = document.querySelectorAll('#timelineMode .segmented__btn');
    modeBtns.forEach(btn => {
      btn.addEventListener('clip', () => {});
      btn.addEventListener('click', () => {
        modeBtns.forEach(b => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        const mode = btn.getAttribute('data-mode');
        this.state.timelineMode = mode;
        this.renderTimelineMode(mode);
        App.toast(`Switched to ${mode === 'guided' ? 'guided sequence' : 'advanced timeline'} mode`, 'neutral');
      });
    });
    // Playhead drag
    const playhead = document.getElementById('playhead');
    const tracks = document.getElementById('tlTracks');
    if (playhead && tracks) {
      let dragging = false;
      const move = (clientX) => {
        const rect = tracks.getBoundingClientRect();
        const pct = Math.max(0, Math.min(100, ((clientX - rect.left - 120) / (rect.width - 120)) * 100));
        playhead.style.left = pct + '%';
        // Update timecode
        const total = 78;
        const t = (pct / 100) * total;
        const tcEl = document.querySelector('.tl-playhead__time');
        if (tcEl) tcEl.textContent = this.formatTC(t);
        const headerTC = document.getElementById('tcCurrent');
        if (headerTC) headerTC.textContent = this.formatTC(t);
      };
      playhead.querySelector('.tl-playhead__handle').addEventListener('mousedown', (e) => {
        dragging = true;
        e.preventDefault();
      });
      document.addEventListener('mousemove', (e) => { if (dragging) move(e.clientX); });
      document.addEventListener('mouseup', () => { dragging = false; });
      tracks.addEventListener('click', (e) => {
        if (e.target === tracks || e.target.classList.contains('tl-track-area')) {
          move(e.clientX);
        }
      });
    }
    // Reorder drawing elements — drag clips within drawing track
    this.bindClipDrag();
    // Timeline zoom (mock)
    const zoomDisp = document.getElementById('timelineZoom');
    document.querySelectorAll('.timeline__head .tool-btn').forEach(btn => {
      const tip = btn.getAttribute('data-tip') || '';
      if (tip.includes('Zoom in')) btn.addEventListener('click', () => {
        App.toast('Timeline zoomed in (mock)', 'neutral');
        if (zoomDisp) zoomDisp.textContent = '120%';
      });
      if (tip.includes('Zoom out')) btn.addEventListener('click', () => {
        App.toast('Timeline zoomed out (mock)', 'neutral');
        if (zoomDisp) zoomDisp.textContent = '80%';
      });
    });
  },

  bindClipDrag() {
    // Drag-and-drop reorder on drawing track
    const track = document.getElementById('drawingTrack');
    if (!track) return;
    let dragSrc = null;
    track.querySelectorAll('.tl-clip').forEach(clip => {
      clip.setAttribute('draggable', 'true');
      clip.addEventListener('dragstart', (e) => {
        dragSrc = clip;
        clip.style.opacity = '0.4';
        e.dataTransfer.effectAllowed = 'move';
      });
      clip.addEventListener('dragend', () => {
        clip.style.opacity = '';
      });
      clip.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
      });
      clip.addEventListener('drop', (e) => {
        e.preventDefault();
        if (!dragSrc || dragSrc === clip) return;
        // Swap visual position (mock — real engine would rewrite start/duration)
        const srcLeft = dragSrc.style.left;
        const srcWidth = dragSrc.style.width;
        dragSrc.style.left = clip.style.left;
        dragSrc.style.width = clip.style.width;
        clip.style.left = srcLeft;
        clip.style.width = srcWidth;
        App.toast('Reordered drawing elements (mock)', 'success');
      });
      // Click to select
      clip.addEventListener('click', (e) => {
        e.stopPropagation();
        track.querySelectorAll('.tl-clip').forEach(c => c.classList.remove('is-selected'));
        clip.classList.add('is-selected');
        App.toast('Drawing element selected — adjust timing in the inspector', 'neutral');
      });
    });
  },

  renderTimelineMode(mode) {
    const body = document.getElementById('guidedView');
    if (!body) return;
    if (mode === 'advanced') {
      body.querySelectorAll('.tl-clip--scene span').forEach(s => s.style.display = 'none');
      body.querySelectorAll('.tl-clip__label').forEach(s => s.style.display = 'none');
      // Add per-stroke lanes indicator
      const drawingTrack = document.getElementById('drawingTrack');
      if (drawingTrack && !drawingTrack.querySelector('.tl-advanced-marker')) {
        const marker = document.createElement('div');
        marker.className = 'tl-advanced-marker';
        marker.style.cssText = 'position:absolute;left:12.8%;top:0;font-size:9px;color:var(--text-tertiary);font-family:var(--font-mono);padding-top:2px';
        marker.textContent = '8 strokes · 1.75 s avg';
        drawingTrack.appendChild(marker);
      }
    } else {
      body.querySelectorAll('.tl-clip--scene span').forEach(s => s.style.display = '');
      body.querySelectorAll('.tl-clip__label').forEach(s => s.style.display = '');
      const adv = document.querySelector('.tl-advanced-marker');
      if (adv) adv.remove();
    }
  },

  /* ---------- Path editor ---------- */
  bindPathEditor() {
    // Close handlers
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!document.getElementById('pathEditor').hidden) this.closePathEditor();
        if (!document.getElementById('aiModal').hidden) this.closeModal();
        if (!document.getElementById('unsupportedModal').hidden) this.closeUnsupportedModal();
      }
    });
  },

  openPathEditor() {
    document.getElementById('pathEditor').hidden = false;
    App.toast('Opened drawing-path correction — isolated mode', 'neutral');
  },
  closePathEditor() {
    document.getElementById('pathEditor').hidden = true;
  },
  applyPathEdit() {
    this.closePathEditor();
    App.toast('Path corrected — stroke 5 updated', 'success');
    // Mark wire outdated (downstream)
    this.markOutdated();
  },

  /* ---------- AI correction modal ---------- */
  openModal() {
    document.getElementById('aiModal').hidden = false;
  },
  closeModal() {
    document.getElementById('aiModal').hidden = true;
  },
  acceptCorrection() {
    // UX-02-FI-R3 (WP5.8): studio-interactions.js overrides this with the
    // REAL proposal application (model mutation + undo + persistence).
    // This fallback keeps the control honest if the controller is absent.
    this.closeModal();
    App.toast('Correction accepted — 3 downstream stages marked outdated', 'success');
    this.markOutdated();
  },
  rejectCorrection() {
    // UX-02-FI-R3 (WP5.8): overridden by studio-interactions.js with the
    // real no-op rejection (model state untouched).
    this.closeModal();
    App.toast('Correction rejected — no changes made', 'neutral');
  },

  markOutdated() {
    // Mark scenes 3, 4, 5 as outdated in the scene list
    [3, 4, 5].forEach(n => {
      const item = document.querySelector(`.scene-item[data-scene="${n}"]`);
      if (item) {
        const dot = item.querySelector('.status-dot');
        if (dot) {
          dot.className = 'status-dot status-dot--warning';
          dot.setAttribute('data-tip', 'Outdated');
        }
        item.classList.add('is-outdated');
      }
    });
    // Mark the wire as outdated (already is, but pulse)
    const wire = document.querySelector('[data-obj="wire"]');
    if (wire) wire.classList.add('is-outdated');
  },

  /* ---------- Unsupported modal ---------- */
  openUnsupportedModal() {
    document.getElementById('unsupportedModal').hidden = false;
  },
  closeUnsupportedModal() {
    document.getElementById('unsupportedModal').hidden = true;
  },

  /* ---------- Keyboard ---------- */
  bindKeyboard() {
    document.addEventListener('keydown', (e) => {
      // Space → play/pause
      if (e.key === ' ' && !e.target.matches('input, textarea, select')) {
        e.preventDefault();
        const play = document.getElementById('playBtn');
        if (play) play.click();
      }
      // V → select tool
      if (e.key.toLowerCase() === 'v' && !e.target.matches('input, textarea, select')) {
        App.toast('Select tool (mock)', 'neutral');
      }
    });
  },

  /* ---------- Helpers ---------- */
  formatTC(t) {
    const m = Math.floor(t / 60);
    const s = Math.floor(t % 60);
    const f = Math.floor((t % 1) * 24);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(f).padStart(2, '0')}`;
  },
};
