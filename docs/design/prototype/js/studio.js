/* ==========================================================================
   Drawing Studio — interactions
   Implements every interaction required by spec §6.
   All data is mock. No real generation or rendering.
   ========================================================================== */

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
    this.closeModal();
    App.toast('Correction accepted — 3 downstream stages marked outdated', 'success');
    this.markOutdated();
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

document.addEventListener('DOMContentLoaded', () => Studio.init());
