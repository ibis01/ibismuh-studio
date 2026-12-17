/* ==========================================================================
   Ibismuh Studio — Drawing Studio Interaction Model (WP5)
   Extends Studio with:
   - WP5.2: Playback clock (requestAnimationFrame, actual elapsed time)
   - WP5.3: Scene data model (per-scene mock objects and canvas content)
   - WP5.4: Object selection loading real mock properties
   - WP5.5: Semantic drawing schedule (timeline events)
   - WP5.9: Undo/redo with bounded history
   - WP5.10: AI correction proposals (apply/reject with real mutations)
   ========================================================================== */

(function (global) {
  'use strict';

  // Wait for Studio to exist
  if (typeof Studio === 'undefined') {
    // eslint-disable-next-line no-console -- load-order diagnostic: this fires before Studio/UI exists, so there is no toast surface yet
    console.error('studio-interactions.js: Studio not found — load studio.js first');
    return;
  }

  var S = Studio;
  var _UxState = global.UxState; // reserved for scene-content identity wiring (persisted store, UX-02-FI-B)
  var esc = global.esc || function (s) { return String(s || ''); };

  /* ============================================================
   * WP5.3 — Scene data model
   * Six educational scenes with distinct mock content.
   * ============================================================ */
  var SCENE_DATA = [
    {
      id: 'scene-1', title: 'Introduction', durationMs: 10000,
      bg: '#0B0D12', accent: '#7568F5',
      objects: [
        { id: 'obj-title', name: 'Title text', type: 'text', x: 40, y: 120, w: 360, h: 48, text: 'How a Solar Power System Works', durationMs: 2000, drawOrder: 0 },
        { id: 'obj-sun', name: 'Sun icon', type: 'icon', x: 200, y: 240, w: 80, h: 80, color: '#F0B45B', durationMs: 1200, drawOrder: 1 },
        { id: 'obj-arrow', name: 'Arrow to panels', type: 'path', x: 240, y: 280, w: 120, h: 20, color: '#969CAB', durationMs: 800, drawOrder: 2 },
      ],
      narration: 'Welcome! Today we\'ll learn how solar power systems convert sunlight into electricity.',
    },
    {
      id: 'scene-2', title: 'Solar panels', durationMs: 12000,
      bg: '#0B0D12', accent: '#36C99A',
      objects: [
        { id: 'obj-panel', name: 'Solar panel', type: 'rect', x: 60, y: 100, w: 180, h: 120, color: '#36C99A', durationMs: 1800, drawOrder: 0 },
        { id: 'obj-cell', name: 'Photovoltaic cell', type: 'rect', x: 90, y: 130, w: 120, h: 60, color: '#1a3a2a', durationMs: 1200, drawOrder: 1 },
        { id: 'obj-label', name: 'Label: PV cell', type: 'text', x: 80, y: 230, w: 160, h: 24, text: 'Photovoltaic cell', durationMs: 600, drawOrder: 2 },
      ],
      narration: 'Solar panels contain photovoltaic cells that convert sunlight directly into DC electricity.',
    },
    {
      id: 'scene-3', title: 'Charge controller', durationMs: 10000,
      bg: '#0B0D12', accent: '#F0B45B',
      objects: [
        { id: 'obj-cc', name: 'Charge controller', type: 'rect', x: 60, y: 100, w: 140, h: 90, color: '#F0B45B', durationMs: 1500, drawOrder: 0 },
        { id: 'obj-wire1', name: 'Wire: panel → controller', type: 'path', x: 200, y: 130, w: 80, h: 20, color: '#969CAB', durationMs: 800, drawOrder: 1 },
        { id: 'obj-cc-label', name: 'Label: regulates flow', type: 'text', x: 60, y: 200, w: 200, h: 24, text: 'Regulates current flow', durationMs: 600, drawOrder: 2 },
      ],
      narration: 'The charge controller regulates the current flowing from the panels to the battery.',
    },
    {
      id: 'scene-4', title: 'Battery storage', durationMs: 11000,
      bg: '#0B0D12', accent: '#EF6B73',
      objects: [
        { id: 'obj-battery', name: 'Battery bank', type: 'rect', x: 60, y: 100, w: 160, h: 100, color: '#EF6B73', durationMs: 1600, drawOrder: 0 },
        { id: 'obj-wire2', name: 'Wire: controller → battery', type: 'path', x: 200, y: 130, w: 80, h: 20, color: '#969CAB', durationMs: 800, drawOrder: 1 },
        { id: 'obj-capacity', name: 'Label: capacity', type: 'text', x: 60, y: 210, w: 180, h: 24, text: 'Stores energy for later use', durationMs: 600, drawOrder: 2 },
      ],
      narration: 'The battery bank stores the energy collected during the day for use at night.',
    },
    {
      id: 'scene-5', title: 'Inverter and household electricity', durationMs: 12000,
      bg: '#0B0D12', accent: '#9B8AFF',
      objects: [
        { id: 'obj-inverter', name: 'Inverter', type: 'rect', x: 60, y: 100, w: 130, h: 90, color: '#9B8AFF', durationMs: 1400, drawOrder: 0 },
        { id: 'obj-wire3', name: 'Wire: battery → inverter', type: 'path', x: 190, y: 130, w: 80, h: 20, color: '#969CAB', durationMs: 800, drawOrder: 1 },
        { id: 'obj-home', name: 'Household AC', type: 'text', x: 60, y: 200, w: 200, h: 24, text: 'DC → AC for household use', durationMs: 600, drawOrder: 2 },
      ],
      narration: 'The inverter converts the DC electricity from the battery into AC for household appliances.',
    },
    {
      id: 'scene-6', title: 'Complete system overview', durationMs: 13000,
      bg: '#0B0D12', accent: '#7568F5',
      objects: [
        { id: 'obj-sys-title', name: 'System title', type: 'text', x: 40, y: 60, w: 360, h: 40, text: 'Complete Solar Power System', durationMs: 1000, drawOrder: 0 },
        { id: 'obj-flow', name: 'Energy flow diagram', type: 'path', x: 60, y: 120, w: 320, h: 100, color: '#7568F5', durationMs: 2500, drawOrder: 1 },
        { id: 'obj-summary', name: 'Summary text', type: 'text', x: 60, y: 240, w: 320, h: 48, text: 'Sun → Panels → Controller → Battery → Inverter → Home', durationMs: 800, drawOrder: 2 },
      ],
      narration: 'Here\'s the complete system — from sunlight to usable household electricity.',
    },
  ];

  /* ============================================================
   * WP5.5 — Semantic timeline events
   * Derive events from the scene objects' drawOrder and durationMs.
   * ============================================================ */
  function buildTimelineEvents(scene) {
    var events = [];
    var startMs = 0;
    var sorted = scene.objects.slice().sort(function (a, b) { return a.drawOrder - b.drawOrder; });
    sorted.forEach(function (obj, i) {
      events.push({
        id: 'evt-' + obj.id,
        objectId: obj.id,
        track: 'drawing',
        startMs: startMs,
        durationMs: obj.durationMs,
        order: i,
      });
      startMs += obj.durationMs;
    });
    return events;
  }

  function getSceneData(index) {
    return SCENE_DATA[index] || SCENE_DATA[0];
  }

  /* ============================================================
   * WP5.9 — Undo/redo with bounded history
   * ============================================================ */
  var undoStack = [];
  var redoStack = [];
  var MAX_HISTORY = 50;

  function pushUndo(label, before, after) {
    undoStack.push({ label: label, before: before, after: after, ts: Date.now() });
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack.length = 0; // clear redo on new action
    updateUndoRedoButtons();
  }

  function undo() {
    if (undoStack.length === 0) { App.toast('Nothing to undo', 'neutral'); return; }
    var entry = undoStack.pop();
    redoStack.push(entry);
    applySnapshot(entry.before);
    App.toast('Undo: ' + entry.label, 'neutral');
    updateUndoRedoButtons();
  }

  function redo() {
    if (redoStack.length === 0) { App.toast('Nothing to redo', 'neutral'); return; }
    var entry = redoStack.pop();
    undoStack.push(entry);
    applySnapshot(entry.after);
    App.toast('Redo: ' + entry.label, 'neutral');
    updateUndoRedoButtons();
  }

  function applySnapshot(snapshot) {
    if (!snapshot || !snapshot.sceneIndex) return;
    SCENE_DATA[snapshot.sceneIndex] = JSON.parse(JSON.stringify(snapshot.sceneData));
    renderCanvas(snapshot.sceneIndex);
    renderTimeline(snapshot.sceneIndex);
    if (snapshot.objectId) loadObjectInspector(snapshot.sceneIndex, snapshot.objectId);
  }

  function snapshotScene(sceneIndex) {
    return { sceneIndex: sceneIndex, sceneData: JSON.parse(JSON.stringify(getSceneData(sceneIndex))) };
  }

  function updateUndoRedoButtons() {
    var undoBtn = document.getElementById('undoBtn');
    var redoBtn = document.getElementById('redoBtn');
    if (undoBtn) undoBtn.disabled = (undoStack.length === 0);
    if (redoBtn) redoBtn.disabled = (redoStack.length === 0);
  }

  /* ============================================================
   * WP5.2 — Playback clock (requestAnimationFrame)
   * ============================================================ */
  var rafId = null;
  var playbackStartTime = 0;
  var playbackPosition = 0; // ms
  var totalDurationMs = 0;

  function computeTotalDuration() {
    totalDurationMs = 0;
    SCENE_DATA.forEach(function (s) { totalDurationMs += s.durationMs; });
    return totalDurationMs;
  }

  function _sceneStartOffset(sceneIndex) { // reserved: per-scene seek positioning (wired with persisted scene store, UX-02-FI-B)
    var offset = 0;
    for (var i = 0; i < sceneIndex; i++) offset += SCENE_DATA[i].durationMs;
    return offset;
  }

  function startPlayback() {
    if (rafId) return; // prevent multiple loops
    computeTotalDuration();
    playbackStartTime = performance.now() - playbackPosition;
    var timecodeEl = document.getElementById('timecode');
    var playhead = document.getElementById('playhead');
    var tracks = document.getElementById('timelineTracks');

    function tick(now) {
      playbackPosition = now - playbackStartTime;
      if (playbackPosition >= totalDurationMs) {
        // End of playback
        playbackPosition = 0;
        stopPlayback();
        App.toast('Playback complete', 'neutral');
        return;
      }
      // Update timecode
      if (timecodeEl) {
        var s = Math.floor(playbackPosition / 1000);
        var m = Math.floor(s / 60);
        var sec = (s % 60).toString().padStart(2, '0');
        timecodeEl.textContent = '00:' + m.toString().padStart(2, '0') + ':' + sec;
      }
      // Update playhead position
      if (playhead && tracks) {
        var pct = (playbackPosition / totalDurationMs) * 100;
        playhead.style.left = pct + '%';
      }
      // Auto-advance scene selection based on playback position
      var sceneIdx = 0;
      var acc = 0;
      for (var i = 0; i < SCENE_DATA.length; i++) {
        if (playbackPosition >= acc && playbackPosition < acc + SCENE_DATA[i].durationMs) {
          sceneIdx = i;
          break;
        }
        acc += SCENE_DATA[i].durationMs;
      }
      if (S.state.selectedScene !== sceneIdx) {
        S.state.selectedScene = sceneIdx;
        selectSceneUI(sceneIdx);
      }
      rafId = requestAnimationFrame(tick);
    }
    rafId = requestAnimationFrame(tick);
  }

  function stopPlayback() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
  }

  function togglePlayback() {
    if (S.state.playing) {
      // Pause
      S.state.playing = false;
      stopPlayback();
    } else {
      // Play
      S.state.playing = true;
      startPlayback();
    }
    var play = document.getElementById('playBtn');
    if (play) {
      play.innerHTML = lucide(S.state.playing ? 'pause' : 'play', 18);
      play.classList.toggle('is-active', S.state.playing);
      play.setAttribute('aria-label', S.state.playing ? 'Pause playback' : 'Play');
    }
    App.toast(S.state.playing ? 'Playback started' : 'Paused at ' + formatTime(playbackPosition), S.state.playing ? 'success' : 'neutral');
  }

  function seekTo(ms) {
    computeTotalDuration();
    playbackPosition = Math.max(0, Math.min(ms, totalDurationMs));
    playbackStartTime = performance.now() - playbackPosition;
    if (timecodeEl) {
      var s = Math.floor(playbackPosition / 1000);
      var m = Math.floor(s / 60);
      timecodeEl.textContent = '00:' + m.toString().padStart(2, '0') + ':' + (s % 60).toString().padStart(2, '0');
    }
    var playhead = document.getElementById('playhead');
    var tracks = document.getElementById('timelineTracks');
    if (playhead && tracks) {
      playhead.style.left = ((playbackPosition / totalDurationMs) * 100) + '%';
    }
  }

  function formatTime(ms) {
    var s = Math.floor(ms / 1000);
    var m = Math.floor(s / 60);
    return m + ':' + (s % 60).toString().padStart(2, '0');
  }

  /* ============================================================
   * WP5.3 — Scene selection with canvas and inspector updates
   * ============================================================ */
  function selectSceneUI(index) {
    // Update scene list CSS
    document.querySelectorAll('.scene-item').forEach(function (item) {
      item.classList.toggle('is-active', +item.getAttribute('data-scene') === index);
    });
    // Update canvas
    renderCanvas(index);
    // Update timeline
    renderTimeline(index);
    // Update inspector head
    var scene = getSceneData(index);
    var head = document.querySelector('.inspector__head strong');
    if (head) head.textContent = 'Scene ' + (index + 1) + ': ' + scene.title;
    // Update scene navigator meta
    var sceneMeta = document.querySelector('.scene-item.is-active .scene-item__meta');
    if (sceneMeta) sceneMeta.textContent = scene.durationMs + 'ms · ' + scene.objects.length + ' objects';
  }

  function renderCanvas(sceneIndex) {
    var canvas = document.querySelector('.canvas, .canvas__stage, [class*="canvas"]');
    if (!canvas) return;
    var scene = getSceneData(sceneIndex);
    // Render SVG mock canvas content
    var svgParts = [];
    svgParts.push('<rect width="100%" height="100%" fill="' + scene.bg + '"/>');
    scene.objects.forEach(function (obj) {
      if (obj.type === 'text') {
        svgParts.push('<text x="' + (obj.x + 8) + '" y="' + (obj.y + 20) + '" fill="' + (obj.color || scene.accent) + '" font-family="Inter" font-size="14" font-weight="600">' + esc(obj.text || obj.name) + '</text>');
      } else if (obj.type === 'rect') {
        svgParts.push('<rect x="' + obj.x + '" y="' + obj.y + '" width="' + obj.w + '" height="' + obj.h + '" rx="8" fill="' + (obj.color || scene.accent) + '" opacity="0.85"/>');
      } else if (obj.type === 'path') {
        svgParts.push('<path d="M ' + obj.x + ' ' + (obj.y + obj.h / 2) + ' L ' + (obj.x + obj.w) + ' ' + (obj.y + obj.h / 2) + '" stroke="' + (obj.color || scene.accent) + '" stroke-width="2" fill="none" stroke-dasharray="4 4"/>');
      } else {
        // icon placeholder
        svgParts.push('<circle cx="' + (obj.x + obj.w / 2) + '" cy="' + (obj.y + obj.h / 2) + '" r="' + (obj.w / 2) + '" fill="' + (obj.color || scene.accent) + '" opacity="0.8"/>');
      }
    });
    // Draw scene number watermark
    svgParts.push('<text x="16" y="28" fill="#6B7180" font-family="JetBrains Mono" font-size="11">SCENE ' + (sceneIndex + 1) + ' / ' + SCENE_DATA.length + ' — ' + esc(scene.title.toUpperCase()) + '</text>');
    canvas.innerHTML = '<svg class="scene-art" viewBox="0 0 480 320" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">' + svgParts.join('') + '</svg>';
  }

  function renderTimeline(sceneIndex) {
    var scene = getSceneData(sceneIndex);
    var events = buildTimelineEvents(scene);
    var timelineTracks = document.getElementById('timelineTracks');
    if (!timelineTracks) return;
    var maxMs = Math.max.apply(null, events.map(function (e) { return e.startMs + e.durationMs; })) || 1;
    var html = [];
    events.forEach(function (evt) {
      var obj = scene.objects.find(function (o) { return o.id === evt.objectId; });
      var pct = (evt.startMs / maxMs) * 100;
      var width = (evt.durationMs / maxMs) * 100;
      html.push('<div class="timeline-event" data-event-id="' + esc(evt.id) + '" data-object-id="' + esc(evt.objectId) + '" style="left:' + pct.toFixed(1) + '%;width:' + width.toFixed(1) + '%" title="' + esc(obj ? obj.name : '') + ' (' + evt.durationMs + 'ms)"></div>');
    });
    timelineTracks.innerHTML = html.join('');
  }

  /* ============================================================
   * WP5.4 — Object selection loads actual mock properties
   * ============================================================ */
  function loadObjectInspector(sceneIndex, objectId) {
    var scene = getSceneData(sceneIndex);
    var obj = scene.objects.find(function (o) { return o.id === objectId; });
    if (!obj) return;
    // Update inspector head
    var head = document.querySelector('.inspector__head strong');
    if (head) head.textContent = obj.name;
    // Update drawing tab fields (Position, Scale, Opacity, etc.)
    var xInput = document.getElementById('insp-x');
    var yInput = document.getElementById('insp-y');
    var wInput = document.getElementById('insp-w');
    var hInput = document.getElementById('insp-h');
    var durInput = document.getElementById('insp-duration');
    if (xInput) xInput.value = obj.x;
    if (yInput) yInput.value = obj.y;
    if (wInput) wInput.value = obj.w;
    if (hInput) hInput.value = obj.h;
    if (durInput) durInput.value = obj.durationMs;
    // Store the selected object ID for editing
    S.state.selectedObjectId = objectId;
    S.state.selectedSceneData = sceneIndex;
  }

  /* ============================================================
   * WP5.10 — AI correction proposals
   * ============================================================ */
  var AI_PROPOSALS = [
    {
      id: 'ai-1', problem: 'Text opacity too low for readability', sceneIndex: 1, objectId: 'obj-label',
      original: { opacity: 0.4 }, proposed: { opacity: 0.9 },
      explanation: 'Increasing text opacity to 0.9 improves contrast and readability at 1080p.',
      affectedStages: ['drawing', 'review'],
    },
    {
      id: 'ai-2', problem: 'Drawing duration too short for comprehension', sceneIndex: 2, objectId: 'obj-cc-label',
      original: { durationMs: 600 }, proposed: { durationMs: 1200 },
      explanation: 'Doubling the label duration from 600ms to 1200ms gives viewers more time to read the annotation.',
      affectedStages: ['drawing', 'voice', 'review'],
    },
  ];

  function applyAIProposal(proposalId) {
    var proposal = AI_PROPOSALS.find(function (p) { return p.id === proposalId; });
    if (!proposal) return;
    var scene = getSceneData(proposal.sceneIndex);
    var obj = scene.objects.find(function (o) { return o.id === proposal.objectId; });
    if (!obj) return;
    var before = snapshotScene(proposal.sceneIndex);
    // Apply the proposed change
    Object.keys(proposal.proposed).forEach(function (key) { obj[key] = proposal.proposed[key]; });
    var after = snapshotScene(proposal.sceneIndex);
    pushUndo('AI: ' + proposal.problem, before, after);
    renderCanvas(proposal.sceneIndex);
    renderTimeline(proposal.sceneIndex);
    // Invalidate dependent stages
    invalidateStages(proposal.affectedStages);
    App.toast('AI correction applied: ' + proposal.problem, 'success');
  }

  function rejectAIProposal(proposalId) {
    var proposal = AI_PROPOSALS.find(function (p) { return p.id === proposalId; });
    if (!proposal) return;
    App.toast('AI correction rejected — no changes made', 'neutral');
  }

  function invalidateStages(stages) {
    // Mark affected stages as outdated in the stage navigator
    stages.forEach(function (stageId) {
      var stageEl = document.querySelector('.stage[data-stage="' + stageId + '"]');
      if (stageEl) {
        stageEl.classList.remove('is-done');
        stageEl.classList.add('is-outdated');
      }
    });
  }

  /* ============================================================
   * Wire into Studio
   * ============================================================ */
  // Override bindToolbar for proper playback
  var _origBindToolbar = S.bindToolbar.bind(S); // captured for potential restore; the override below fully replaces toolbar binding
  S.bindToolbar = function () {
    var play = document.getElementById('playBtn');
    if (play) {
      play.addEventListener('click', function () { togglePlayback(); });
    }
    var undo = document.getElementById('undoBtn');
    var redo = document.getElementById('redoBtn');
    if (undo) undo.addEventListener('click', function () { undo(); });
    if (redo) redo.addEventListener('click', function () { redo(); });
    var ai = document.getElementById('aiBtn');
    if (ai) ai.addEventListener('click', function () { if (S.openModal) S.openModal(); });
    // Seek: click on timeline track area
    var timelineTracks = document.getElementById('timelineTracks');
    if (timelineTracks) {
      timelineTracks.addEventListener('click', function (e) {
        if (S.state.playing) return; // don't seek during playback
        var rect = timelineTracks.getBoundingClientRect();
        var pct = (e.clientX - rect.left) / rect.width;
        computeTotalDuration();
        seekTo(Math.round(pct * totalDurationMs));
      });
    }
  };

  // Override bindSceneList for proper scene selection
  S.bindSceneList = function () {
    document.querySelectorAll('.scene-item').forEach(function (item, idx) {
      item.addEventListener('click', function () {
        S.state.selectedScene = idx;
        selectSceneUI(idx);
        App.toast('Selected scene ' + (idx + 1) + ': ' + getSceneData(idx).title, 'neutral');
      });
    });
  };

  // Override bindHierarchy for proper object selection
  S.bindHierarchy = function () {
    document.querySelectorAll('.tree-item__row').forEach(function (row) {
      if (row.closest('.tree-item--root > .tree-item__row')) return;
      row.addEventListener('click', function (e) {
        document.querySelectorAll('.tree-item__row').forEach(function (r) { r.classList.remove('is-selected'); });
        row.classList.add('is-selected');
        var item = row.closest('.tree-item');
        var objId = item.getAttribute('data-obj');
        if (objId) {
          loadObjectInspector(S.state.selectedScene, objId);
          S.state.selectedObject = objId;
        }
        e.stopPropagation();
      });
    });
  };

  // Initialize after DOM is ready
  var origInit = S.init.bind(S);
  S.init = function () {
    origInit();
    computeTotalDuration();
    renderCanvas(S.state.selectedScene);
    renderTimeline(S.state.selectedScene);
    updateUndoRedoButtons();
  };

  // Expose for tests
  global.StudioInteractions = {
    SCENE_DATA: SCENE_DATA,
    buildTimelineEvents: buildTimelineEvents,
    getSceneData: getSceneData,
    selectSceneUI: selectSceneUI,
    renderCanvas: renderCanvas,
    renderTimeline: renderTimeline,
    loadObjectInspector: loadObjectInspector,
    togglePlayback: togglePlayback,
    seekTo: seekTo,
    undo: undo,
    redo: redo,
    pushUndo: pushUndo,
    applyAIProposal: applyAIProposal,
    rejectAIProposal: rejectAIProposal,
    invalidateStages: invalidateStages,
    computeTotalDuration: computeTotalDuration,
    playbackPosition: function () { return playbackPosition; },
    isPlaying: function () { return S.state.playing; },
    undoCount: function () { return undoStack.length; },
    redoCount: function () { return redoStack.length; },
  };
})(window);
