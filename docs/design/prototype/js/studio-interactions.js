/* ==========================================================================
   Ibismuh Studio — Drawing Studio Interaction Controller (WP5, UX-02-FI-R3)
   ==========================================================================
   The ONE coordinated interaction controller on top of Studio (studio.js
   keeps the identity gate + static-shell binds; this file owns the live
   model). No third competing module exists.

   UX-02-FI-R3 repairs delivered here (each fixes an independently
   reproduced defect):
   - WP5.1 DOM CONTRACT — selectors match the real HTML ids exactly:
     timecode  #tcCurrent   (was #timecode — silent no-op),
     tracks    #tlTracks    (was #timelineTracks — silent no-op),
     drawing   #drawingTrack, playhead #playhead, canvas #board>#sceneLayer.
     The broad `[class*="canvas"]` selector that wiped the whole
     canvas-area section (toolbar, zoom, stage) is GONE.
   - WP5.2 PLAYBACK CLOCK — one authoritative playhead position; elapsed-
     time-based playback via requestAnimationFrame with a rafId guard;
     play/pause/resume/seek/restart; end-of-timeline stops playback and
     resets the playing state (was left true); `seekTo(1000)` no longer
     throws ReferenceError (timecodeEl is resolved per call).
   - WP5.3 SCENE MODEL — scenes carry stable ids, titles, durations,
     objects, narration; per-production scenes persist through
     UxState.mutateProductionState (project isolation: each navigation is a
     fresh boot with empty undo history).
   - WP5.4 OBJECT INSPECTOR — selecting an object loads its ACTUAL
     properties into the id'd inputs; edits mutate the model + canvas with
     validation (no negative or non-finite durations) and integrate with
     undo/redo.
   - WP5.5 TIMELINE — scene clips, drawing events, ruler and totals derive
     from the model and reflect mutations.
   - WP5.6 OBJECT OPS — insert / duplicate / delete / reorder (layer) /
     visibility, all undoable and persisted.
   - WP5.7 UNDO/REDO — the first-scene defect (`!snapshot.sceneIndex`
     rejected scene index 0) is fixed with an explicit null check; the
     button handlers no longer shadow the undo()/redo() functions; redo is
     cleared after a divergent edit; buttons reflect enabled state.
   - WP5.8 AI CORRECTIONS — mocked proposals mutate real model state on
     accept, mutate nothing on reject, and ride undo/redo + persistence.
   ========================================================================== */

(function (global) {
  'use strict';

  // Wait for Studio to exist (load order: studio.js first — see index notes).
  if (typeof Studio === 'undefined') {
    // eslint-disable-next-line no-console -- load-order diagnostic: this fires before Studio/UI exists, so there is no toast surface yet
    console.error('studio-interactions.js: Studio not found — load studio.js first');
    return;
  }

  var S = Studio;
  var esc = global.esc || function (s) { return String(s || ''); };

  /* ============================================================
   * WP5.1 — the explicit, stable DOM contract (real HTML ids)
   * ============================================================ */
  var DOM = {
    timecode: 'tcCurrent',
    tracks: 'tlTracks',
    drawingTrack: 'drawingTrack',
    sceneTrack: 'sceneTrack',
    ruler: 'tlRuler',
    total: 'tlTotal',
    sceneListMeta: 'sceneListMeta',
    playhead: 'playhead',
    sceneList: 'sceneList',
    hierarchy: 'hierarchyTree',
    board: 'board'
  };

  function el(id) { return document.getElementById(id); }

  /* ============================================================
   * WP5.3 — Scene data model
   * The solar benchmark set is the DEFAULT model (the explicitly
   * identified benchmark demo, library:p01, and the param-less
   * labelled demo). A persisted user/draft project boots with ITS OWN
   * scenes (window.__uxStudioProject — set by the studio.js identity
   * gate BEFORE Studio.init()).
   * ============================================================ */
  var SCENE_DATA = [
    {
      id: 'scene-1', title: 'Introduction', durationMs: 10000,
      bg: '#0B0D12', accent: '#7568F5',
      objects: [
        { id: 'obj-title', name: 'Title text', type: 'text', x: 40, y: 120, w: 360, h: 48, text: 'How a Solar Power System Works', durationMs: 2000, drawOrder: 0 },
        { id: 'obj-sun', name: 'Sun icon', type: 'icon', x: 200, y: 240, w: 80, h: 80, color: '#F0B45B', durationMs: 1200, drawOrder: 1 },
        { id: 'obj-arrow', name: 'Arrow to panels', type: 'path', x: 240, y: 280, w: 120, h: 20, color: '#969CAB', durationMs: 800, drawOrder: 2 }
      ],
      narration: 'Welcome! Today we\'ll learn how solar power systems convert sunlight into electricity.'
    },
    {
      id: 'scene-2', title: 'Solar panels', durationMs: 12000,
      bg: '#0B0D12', accent: '#36C99A',
      objects: [
        { id: 'obj-panel', name: 'Solar panel', type: 'rect', x: 60, y: 100, w: 180, h: 120, color: '#36C99A', durationMs: 1800, drawOrder: 0 },
        { id: 'obj-cell', name: 'Photovoltaic cell', type: 'rect', x: 90, y: 130, w: 120, h: 60, color: '#1a3a2a', durationMs: 1200, drawOrder: 1 },
        { id: 'obj-label', name: 'Label: PV cell', type: 'text', x: 80, y: 230, w: 160, h: 24, text: 'Photovoltaic cell', durationMs: 600, drawOrder: 2 }
      ],
      narration: 'Solar panels contain photovoltaic cells that convert sunlight directly into DC electricity.'
    },
    {
      id: 'scene-3', title: 'Charge controller', durationMs: 10000,
      bg: '#0B0D12', accent: '#F0B45B',
      objects: [
        { id: 'obj-cc', name: 'Charge controller', type: 'rect', x: 60, y: 100, w: 140, h: 90, color: '#F0B45B', durationMs: 1500, drawOrder: 0 },
        { id: 'obj-wire1', name: 'Wire: panel → controller', type: 'path', x: 200, y: 130, w: 80, h: 20, color: '#969CAB', durationMs: 800, drawOrder: 1 },
        { id: 'obj-cc-label', name: 'Label: regulates flow', type: 'text', x: 60, y: 200, w: 200, h: 24, text: 'Regulates current flow', durationMs: 600, drawOrder: 2 }
      ],
      narration: 'The charge controller regulates the current flowing from the panels to the battery.'
    },
    {
      id: 'scene-4', title: 'Battery storage', durationMs: 11000,
      bg: '#0B0D12', accent: '#EF6B73',
      objects: [
        { id: 'obj-battery', name: 'Battery bank', type: 'rect', x: 60, y: 100, w: 160, h: 100, color: '#EF6B73', durationMs: 1600, drawOrder: 0 },
        { id: 'obj-wire2', name: 'Wire: controller → battery', type: 'path', x: 200, y: 130, w: 80, h: 20, color: '#969CAB', durationMs: 800, drawOrder: 1 },
        { id: 'obj-capacity', name: 'Label: capacity', type: 'text', x: 60, y: 210, w: 180, h: 24, text: 'Stores energy for later use', durationMs: 600, drawOrder: 2 }
      ],
      narration: 'The battery bank stores the energy collected during the day for use at night.'
    },
    {
      id: 'scene-5', title: 'Inverter and household electricity', durationMs: 12000,
      bg: '#0B0D12', accent: '#9B8AFF',
      objects: [
        { id: 'obj-inverter', name: 'Inverter', type: 'rect', x: 60, y: 100, w: 130, h: 90, color: '#9B8AFF', durationMs: 1400, drawOrder: 0 },
        { id: 'obj-wire3', name: 'Wire: battery → inverter', type: 'path', x: 190, y: 130, w: 80, h: 20, color: '#969CAB', durationMs: 800, drawOrder: 1 },
        { id: 'obj-home', name: 'Household AC', type: 'text', x: 60, y: 200, w: 200, h: 24, text: 'DC → AC for household use', durationMs: 600, drawOrder: 2 }
      ],
      narration: 'The inverter converts the DC electricity from the battery into AC for household appliances.'
    },
    {
      id: 'scene-6', title: 'Complete system overview', durationMs: 13000,
      bg: '#0B0D12', accent: '#7568F5',
      objects: [
        { id: 'obj-sys-title', name: 'System title', type: 'text', x: 40, y: 60, w: 360, h: 40, text: 'Complete Solar Power System', durationMs: 1000, drawOrder: 0 },
        { id: 'obj-flow', name: 'Energy flow diagram', type: 'path', x: 60, y: 120, w: 320, h: 100, color: '#7568F5', durationMs: 2500, drawOrder: 1 },
        { id: 'obj-summary', name: 'Summary text', type: 'text', x: 60, y: 240, w: 320, h: 48, text: 'Sun → Panels → Controller → Battery → Inverter → Home', durationMs: 800, drawOrder: 2 }
      ],
      narration: 'Here\'s the complete system — from sunlight to usable household electricity.'
    }
  ];

  var PROJECT = null;   // { canonicalId, name, family } — set on boot when persisted scenes exist

  function projectContext() { return PROJECT; }

  function loadProjectScenes() {
    var ctx = global.__uxStudioProject;
    if (!ctx || !global.UxState || typeof UxState.productionStateFor !== 'function') return false;
    var st = UxState.productionStateFor(ctx.canonicalId);
    if (!st || !Array.isArray(st.scenes) || st.scenes.length === 0) return false;
    SCENE_DATA = JSON.parse(JSON.stringify(st.scenes));
    PROJECT = { canonicalId: ctx.canonicalId, name: ctx.name, family: ctx.family };
    return true;
  }

  function persistScenes() {
    if (!PROJECT || !global.UxState || typeof UxState.mutateProductionState !== 'function') return false;
    UxState.mutateProductionState(PROJECT.canonicalId, function (st) {
      st.scenes = JSON.parse(JSON.stringify(SCENE_DATA));
    });
    return true;
  }

  function getSceneData(index) {
    var i = Number(index);
    if (!isFinite(i) || i < 0 || i >= SCENE_DATA.length) return SCENE_DATA[0];
    return SCENE_DATA[i];
  }

  function sceneCount() { return SCENE_DATA.length; }

  /* ============================================================
   * WP5.5 — semantic timeline events derived from the scene objects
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
        order: i
      });
      startMs += obj.durationMs;
    });
    return events;
  }

  function computeTotalDuration() {
    var total = 0;
    SCENE_DATA.forEach(function (s) { total += s.durationMs; });
    return total;
  }

  function sceneStartOffset(sceneIndex) {
    var offset = 0;
    for (var i = 0; i < sceneIndex && i < SCENE_DATA.length; i++) offset += SCENE_DATA[i].durationMs;
    return offset;
  }

  function sceneIndexAt(positionMs) {
    var acc = 0;
    for (var i = 0; i < SCENE_DATA.length; i++) {
      if (positionMs < acc + SCENE_DATA[i].durationMs) return i;
      acc += SCENE_DATA[i].durationMs;
    }
    return SCENE_DATA.length - 1;
  }

  /* ============================================================
   * WP5.7 — undo/redo with bounded history
   * ============================================================ */
  var undoStack = [];
  var redoStack = [];
  var MAX_HISTORY = 50;

  function snapshotScene(sceneIndex) {
    return { sceneIndex: sceneIndex, sceneData: JSON.parse(JSON.stringify(getSceneData(sceneIndex))) };
  }

  function pushUndo(label, before, after) {
    undoStack.push({ label: label, before: before, after: after, ts: Date.now() });
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack.length = 0; // a divergent edit clears the redo path
    updateUndoRedoButtons();
  }

  function applySnapshot(snapshot) {
    // WP5.7 FIX: scene index ZERO is valid — only null/undefined reject.
    if (!snapshot || snapshot.sceneIndex == null) return;
    SCENE_DATA[snapshot.sceneIndex] = JSON.parse(JSON.stringify(snapshot.sceneData));
    renderCanvas(snapshot.sceneIndex);
    renderTimeline();
    renderHierarchy(snapshot.sceneIndex);
    persistScenes();
  }

  function undo() {
    if (undoStack.length === 0) { App.toast('Nothing to undo', 'neutral'); return false; }
    var entry = undoStack.pop();
    redoStack.push(entry);
    applySnapshot(entry.before);
    App.toast('Undo: ' + entry.label, 'neutral');
    updateUndoRedoButtons();
    return true;
  }

  function redo() {
    if (redoStack.length === 0) { App.toast('Nothing to redo', 'neutral'); return false; }
    var entry = redoStack.pop();
    undoStack.push(entry);
    applySnapshot(entry.after);
    App.toast('Redo: ' + entry.label, 'neutral');
    updateUndoRedoButtons();
    return true;
  }

  function updateUndoRedoButtons() {
    var undoBtn = el('undoBtn');
    var redoBtn = el('redoBtn');
    if (undoBtn) undoBtn.disabled = (undoStack.length === 0);
    if (redoBtn) redoBtn.disabled = (redoStack.length === 0);
  }

  /* ============================================================
   * WP5.2 — the ONE authoritative playback clock
   * ============================================================ */
  var rafId = null;
  var playbackStartTime = 0;
  var playbackPosition = 0; // ms — the single authoritative playhead position
  var totalDurationMs = 0;

  function formatTC(ms) {
    if (typeof S.formatTC === 'function') return S.formatTC(ms / 1000);
    var s = Math.floor(ms / 1000);
    var m = Math.floor(s / 60);
    return String(m).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0') + '.00';
  }

  function updateTimecode(ms) {
    var tc = el(DOM.timecode);           // WP5.1: the REAL id (#tcCurrent)
    if (tc) tc.textContent = formatTC(ms);
  }

  function updatePlayhead() {
    var playhead = el(DOM.playhead);
    if (playhead && totalDurationMs > 0) {
      playhead.style.left = ((playbackPosition / totalDurationMs) * 100).toFixed(1) + '%';
    }
  }

  function setPlaybackPosition(ms) {
    playbackPosition = Math.max(0, Math.min(ms, totalDurationMs));
    playbackStartTime = performance.now() - playbackPosition;
    updateTimecode(playbackPosition);
    updatePlayhead();
  }

  function syncSceneSelectionToPosition() {
    var idx = sceneIndexAt(playbackPosition);
    if (S.state.selectedScene !== idx) {
      S.state.selectedScene = idx;
      selectSceneUI(idx, { silent: true });
    }
  }

  function stopPlayback() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }   // duplicate loop guard
  }

  function updatePlayButton() {
    var play = el('playBtn');
    if (play) {
      play.innerHTML = lucide(S.state.playing ? 'pause' : 'play', 18);
      play.classList.toggle('is-active', S.state.playing);
      play.setAttribute('aria-label', S.state.playing ? 'Pause playback' : 'Play');
    }
  }

  function endOfTimeline() {
    // End-of-timeline: show the final position, STOP, and reset the playing
    // state (previously left `true` with a pause icon on a stopped clock).
    playbackPosition = totalDurationMs;
    updateTimecode(playbackPosition);
    updatePlayhead();
    stopPlayback();
    S.state.playing = false;
    updatePlayButton();
    App.toast('Playback complete — reached the end of the timeline', 'neutral');
  }

  function startPlayback() {
    if (rafId) return; // prevent multiple simultaneous loops
    totalDurationMs = computeTotalDuration();
    if (playbackPosition >= totalDurationMs) playbackPosition = 0; // restart after end
    playbackStartTime = performance.now() - playbackPosition;

    function tick(now) {
      playbackPosition = now - playbackStartTime;
      if (playbackPosition >= totalDurationMs) {
        endOfTimeline();
        return;
      }
      updateTimecode(playbackPosition);
      updatePlayhead();
      syncSceneSelectionToPosition();
      rafId = requestAnimationFrame(tick);
    }
    rafId = requestAnimationFrame(tick);
  }

  function togglePlayback() {
    if (S.state.playing) {
      S.state.playing = false;
      stopPlayback();
      App.toast('Paused at ' + formatTC(playbackPosition), 'neutral');
    } else {
      S.state.playing = true;
      startPlayback();
      App.toast('Playback started', 'success');
    }
    updatePlayButton();
  }

  // WP5.2 FIX — seekTo resolves the timecode element per call (the
  // cross-function `timecodeEl` reference threw ReferenceError here).
  function seekTo(ms) {
    totalDurationMs = computeTotalDuration();
    var target = Number(ms);
    if (!isFinite(target)) target = 0;
    setPlaybackPosition(target);
    syncSceneSelectionToPosition();
    App.toast('Seeked to ' + formatTC(playbackPosition), 'neutral');
  }

  function playbackPositionMs() { return playbackPosition; }
  function isPlaying() { return !!(S.state.playing && rafId); }

  /* ============================================================
   * WP5.3 — scene list rendering (model-driven)
   * ============================================================ */
  function sceneItemSvg(scene) {
    return '<svg viewBox="0 0 80 45"><rect width="80" height="45" fill="' + scene.bg + '"/><rect x="14" y="14" width="24" height="16" fill="none" stroke="' + scene.accent + '" stroke-width="1.5"/></svg>';
  }

  function renderSceneList() {
    var list = el(DOM.sceneList);
    if (!list) return;
    var html = [];
    SCENE_DATA.forEach(function (scene, idx) {
      var start = sceneStartOffset(idx);
      var end = start + scene.durationMs;
      html.push('<li class="scene-item' + (idx === S.state.selectedScene ? ' is-active' : '') + '" data-scene="' + (idx + 1) + '" tabindex="0" role="button" aria-label="Scene ' + (idx + 1) + ': ' + esc(scene.title) + '">' +
        '<div class="scene-item__thumb">' + sceneItemSvg(scene) + '</div>' +
        '<div class="scene-item__info">' +
        '<strong>' + (idx + 1) + ' · ' + esc(scene.title) + '</strong>' +
        '<span class="mono">' + formatTC(start) + ' → ' + formatTC(end) + '</span>' +
        '</div>' +
        '<span class="scene-item__meta" style="display:none">' + scene.durationMs + 'ms · ' + scene.objects.length + ' objects</span>' +
        '<span class="status-dot status-dot--neutral" data-tip="Draft"></span>' +
        '</li>');
    });
    list.innerHTML = html.join('');
    var meta = el(DOM.sceneListMeta);
    if (meta) meta.textContent = SCENE_DATA.length + ' scenes · ' + formatTC(computeTotalDuration());
    bindSceneList();
  }

  function bindSceneList() {
    var items = document.querySelectorAll('.scene-item');
    items.forEach(function (item) {
      var idx = (parseInt(item.getAttribute('data-scene'), 10) || 1) - 1;
      item.addEventListener('click', function () {
        selectScene(idx);
      });
      item.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectScene(idx); }
      });
    });
  }

  function selectScene(index) {
    var i = Number(index);
    if (!isFinite(i) || i < 0 || i >= SCENE_DATA.length) return;
    S.state.selectedScene = i;
    S.state.selectedObjectId = null;
    selectSceneUI(i);
    App.toast('Selected scene ' + (i + 1) + ': ' + getSceneData(i).title, 'neutral');
  }

  function selectSceneUI(index, _opts) {
    document.querySelectorAll('.scene-item').forEach(function (item) {
      var n = parseInt(item.getAttribute('data-scene'), 10);
      item.classList.toggle('is-active', n === index + 1);
    });
    renderCanvas(index);
    renderTimeline();
    renderHierarchy(index);
    var head = document.querySelector('.inspector__head strong');
    if (head) head.textContent = 'Scene ' + (index + 1) + ': ' + getSceneData(index).title;
  }

  /* ============================================================
   * WP5.3 — object hierarchy rendering (model-driven)
   * ============================================================ */
  var ICONS_BY_TYPE = { text: 'type', rect: 'square', path: 'git-branch', icon: 'sun', asset: 'image' };

  function renderHierarchy(sceneIndex) {
    var tree = el(DOM.hierarchy);
    if (!tree) return;
    var scene = getSceneData(sceneIndex);
    var sorted = scene.objects.slice().sort(function (a, b) { return a.drawOrder - b.drawOrder; });
    var rows = sorted.map(function (obj) {
      var selected = (S.state.selectedObjectId === obj.id) ? ' is-selected' : '';
      var hidden = (obj.visible === false) ? ' style="opacity:0.45"' : '';
      return '<li class="tree-item" data-obj="' + esc(obj.id) + '"' + (selected ? ' data-selected="true"' : '') + hidden + '>' +
        '<div class="tree-item__row' + selected + '">' +
        '<span class="tree-spacer"></span>' +
        '<i data-lucide="' + (ICONS_BY_TYPE[obj.type] || 'square') + '" data-size="14"></i>' +
        '<span>' + esc(obj.name) + '</span>' +
        '<span class="tree-badge mono">' + (obj.durationMs / 1000).toFixed(1).replace(/\.0$/, '') + 's</span>' +
        '</div></li>';
    });
    tree.innerHTML = '<li class="tree-item tree-item--root is-expanded">' +
      '<div class="tree-item__row">' +
      '<i data-lucide="chevron-down" data-size="12" class="tree-chev"></i>' +
      '<i data-lucide="folder" data-size="14"></i>' +
      '<span>Scene ' + (sceneIndex + 1) + ' · ' + esc(scene.title) + '</span>' +
      '</div><ul>' + rows.join('') + '</ul></li>';
    if (typeof renderIcons === 'function') renderIcons(tree);
    bindHierarchy();
  }

  function bindHierarchy() {
    var tree = el(DOM.hierarchy);
    if (!tree) return;
    var rootRow = tree.querySelector('.tree-item--root > .tree-item__row');
    if (rootRow) {
      rootRow.addEventListener('click', function (e) {
        var root = tree.querySelector('.tree-item--root');
        root.classList.toggle('is-expanded');
        var chev = rootRow.querySelector('.tree-chev');
        if (chev) chev.setAttribute('data-lucide', root.classList.contains('is-expanded') ? 'chevron-down' : 'chevron-right');
        e.stopPropagation();
      });
    }
    tree.querySelectorAll('.tree-item:not(.tree-item--root)').forEach(function (item) {
      item.querySelector('.tree-item__row').addEventListener('click', function (e) {
        tree.querySelectorAll('.tree-item__row').forEach(function (r) { r.classList.remove('is-selected'); });
        this.classList.add('is-selected');
        tree.querySelectorAll('.tree-item').forEach(function (t) { t.removeAttribute('data-selected'); });
        item.setAttribute('data-selected', 'true');
        var objId = item.getAttribute('data-obj');
        if (objId) {
          S.state.selectedObjectId = objId;
          loadObjectInspector(S.state.selectedScene, objId);
          highlightTimelineEvent(objId);
          App.toast('Selected: ' + (objectById(S.state.selectedScene, objId) || {}).name, 'neutral');
        }
        e.stopPropagation();
      });
    });
  }

  function objectById(sceneIndex, objId) {
    var scene = getSceneData(sceneIndex);
    return scene.objects.find(function (o) { return o.id === objId; }) || null;
  }

  function mintObjectId(scene) {
    var id = 'obj-' + Math.random().toString(36).slice(2, 7);
    while (scene.objects.some(function (o) { return o.id === id; })) {
      id = 'obj-' + Math.random().toString(36).slice(2, 7);
    }
    return id;
  }

  /* ============================================================
   * WP5.3 — canvas rendering into the explicit #board > #sceneLayer
   * ============================================================ */
  var fixtureArtHidden = false;

  function hideFixtureBoardArt() {
    if (fixtureArtHidden) return;
    document.querySelectorAll('#board > g.board-element').forEach(function (g) { g.style.display = 'none'; });
    fixtureArtHidden = true;
  }

  function renderCanvas(sceneIndex) {
    var board = el(DOM.board);
    if (!board) return;
    hideFixtureBoardArt();
    var scene = getSceneData(sceneIndex);
    var layer = document.getElementById('sceneLayer');
    if (!layer) {
      layer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      layer.setAttribute('id', 'sceneLayer');
      board.appendChild(layer);
    }
    var svgParts = [];
    svgParts.push('<rect x="0" y="0" width="480" height="320" fill="' + scene.bg + '"/>');
    var sorted = scene.objects.slice().sort(function (a, b) { return a.drawOrder - b.drawOrder; });
    sorted.forEach(function (obj) {
      if (obj.visible === false) return;
      var fill = obj.color || scene.accent;
      var opacity = (obj.opacity != null) ? obj.opacity : (obj.type === 'rect' ? 0.85 : 1);
      var rotate = (obj.rotation || 0) !== 0
        ? ' transform="rotate(' + obj.rotation + ' ' + (obj.x + obj.w / 2) + ' ' + (obj.y + obj.h / 2) + ')"'
        : '';
      if (obj.type === 'text') {
        svgParts.push('<text x="' + (obj.x + 8) + '" y="' + (obj.y + 20) + '" fill="' + fill + '" font-family="Inter" font-size="14" font-weight="600" opacity="' + opacity + '">' + esc(obj.text || obj.name) + '</text>');
      } else if (obj.type === 'rect') {
        svgParts.push('<rect x="' + obj.x + '" y="' + obj.y + '" width="' + obj.w + '" height="' + obj.h + '" rx="8" fill="' + fill + '" opacity="' + opacity + '"' + rotate + '/>');
      } else if (obj.type === 'path') {
        svgParts.push('<path d="M ' + obj.x + ' ' + (obj.y + obj.h / 2) + ' L ' + (obj.x + obj.w) + ' ' + (obj.y + obj.h / 2) + '" stroke="' + fill + '" stroke-width="2" fill="none" stroke-dasharray="4 4" opacity="' + opacity + '"/>');
      } else if (obj.type === 'asset') {
        var s = Math.min(obj.w / 200, obj.h / 200) || 1;
        svgParts.push('<g transform="translate(' + obj.x + ' ' + obj.y + ') scale(' + s.toFixed(3) + ')" opacity="' + opacity + '"' + rotate + '>' + (obj.svg || '') + '</g>');
      } else {
        svgParts.push('<circle cx="' + (obj.x + obj.w / 2) + '" cy="' + (obj.y + obj.h / 2) + '" r="' + (obj.w / 2) + '" fill="' + fill + '" opacity="' + opacity + '"/>');
      }
    });
    svgParts.push('<text x="16" y="28" fill="#6B7180" font-family="JetBrains Mono" font-size="11">SCENE ' + (sceneIndex + 1) + ' / ' + SCENE_DATA.length + ' — ' + esc(scene.title.toUpperCase()) + '</text>');
    // WP5.1: ONLY the dedicated scene layer is replaced — the canvas-area
    // section, its toolbar, zoom and stage structure are never touched.
    layer.innerHTML = '<svg class="scene-art" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320" x="240" y="60" width="1440" height="960" preserveAspectRatio="xMidYMid meet">' + svgParts.join('') + '</svg>';
  }

  /* ============================================================
   * WP5.5 — timeline rendering (model-driven, mutation-reflecting)
   * ============================================================ */
  function renderTimeline() {
    var tracks = el(DOM.tracks);
    if (!tracks) return;
    var total = computeTotalDuration();
    totalDurationMs = total;

    // Scene clips row
    var sceneTrack = el(DOM.sceneTrack) || tracks.querySelector('.tl-track-area');
    if (sceneTrack) {
      var sceneClips = [];
      var offset = 0;
      SCENE_DATA.forEach(function (scene, idx) {
        var left = (offset / total) * 100;
        var width = (scene.durationMs / total) * 100;
        sceneClips.push('<div class="tl-clip tl-clip--scene' + (idx === S.state.selectedScene ? ' is-active' : '') + '" style="left:' + left.toFixed(1) + '%;width:' + width.toFixed(1) + '%" data-scene-clip="' + idx + '" role="button" tabindex="0" aria-label="Scene ' + (idx + 1) + ' ' + esc(scene.title) + '"><span>' + (idx + 1) + ' · ' + esc(scene.title) + '</span></div>');
        offset += scene.durationMs;
      });
      sceneTrack.innerHTML = sceneClips.join('');
      sceneTrack.querySelectorAll('.tl-clip--scene').forEach(function (clip) {
        clip.addEventListener('click', function (e) { e.stopPropagation(); selectScene(parseInt(clip.getAttribute('data-scene-clip'), 10)); });
      });
    }

    // Drawing events row
    var drawTrack = el(DOM.drawingTrack);
    if (drawTrack) {
      var scene = getSceneData(S.state.selectedScene);
      var events = buildTimelineEvents(scene);
      var sceneStart = sceneStartOffset(S.state.selectedScene);
      var evHtml = [];
      events.forEach(function (evt) {
        var obj = objectById(S.state.selectedScene, evt.objectId) || {};
        var left = ((sceneStart + evt.startMs) / total) * 100;
        var width = (evt.durationMs / total) * 100;
        evHtml.push('<div class="tl-clip tl-clip--draw" style="left:' + left.toFixed(1) + '%;width:' + Math.max(width, 0.8).toFixed(1) + '%" data-event-id="' + esc(evt.id) + '" data-object-id="' + esc(evt.objectId) + '" title="' + esc(obj.name || '') + ' (' + evt.durationMs + 'ms)" role="button" tabindex="0" aria-label="Drawing event ' + esc(obj.name || evt.objectId) + '">' +
          (width > 4 ? '<span class="tl-clip__label">' + esc(obj.name || '') + ' · ' + (evt.durationMs / 1000).toFixed(1).replace(/\.0$/, '') + 's</span>' : '') +
          '</div>');
      });
      drawTrack.innerHTML = evHtml.join('');
      drawTrack.querySelectorAll('.tl-clip--draw').forEach(function (clip) {
        clip.addEventListener('click', function (e) {
          e.stopPropagation();
          var objId = clip.getAttribute('data-object-id');
          selectObject(objId);
        });
      });
    }

    // Ruler + totals
    var ruler = el(DOM.ruler);
    if (ruler) {
      var marks = [];
      var acc = 0;
      SCENE_DATA.forEach(function (scene) {
        marks.push('<span class="mono" style="left:' + ((acc / total) * 100).toFixed(1) + '%">' + formatTC(acc) + '</span>');
        acc += scene.durationMs;
      });
      marks.push('<span class="mono" style="left:100%;right:auto">' + formatTC(total) + '</span>');
      ruler.innerHTML = marks.join('');
    }
    var totalEl = el(DOM.total);
    if (totalEl) totalEl.textContent = formatTC(total) + ' total · ' + SCENE_DATA.length + ' scenes';

    updatePlayhead();
    updateTimecode(Math.min(playbackPosition, total));
  }

  function selectObject(objId) {
    S.state.selectedObjectId = objId;
    renderHierarchy(S.state.selectedScene);
    loadObjectInspector(S.state.selectedScene, objId);
    highlightTimelineEvent(objId);
  }

  function highlightTimelineEvent(objId) {
    document.querySelectorAll('#' + DOM.drawingTrack + ' .tl-clip--draw').forEach(function (c) {
      c.classList.toggle('is-selected', c.getAttribute('data-object-id') === objId);
    });
  }

  /* ============================================================
   * WP5.4 — object inspector (loads ACTUAL properties; edits mutate)
   * ============================================================ */
  function loadObjectInspector(sceneIndex, objectId) {
    var obj = objectById(sceneIndex, objectId);
    if (!obj) return;
    var head = document.querySelector('.inspector__head strong');
    if (head) head.textContent = obj.name;

    var set = function (id, value) { var e = el(id); if (e) e.value = value; };
    set('insp-x', obj.x);
    set('insp-y', obj.y);
    set('insp-w', obj.w);
    set('insp-h', obj.h);
    set('insp-duration', (obj.durationMs / 1000).toFixed(1));
    set('insp-draw-order', obj.drawOrder);
    set('insp-rotation', obj.rotation || 0);
    var rotationVal = el('insp-rotation-val');
    if (rotationVal) rotationVal.textContent = (obj.rotation || 0) + '°';
    var opacity = (obj.opacity != null) ? obj.opacity : 1;
    set('insp-opacity', Math.round(opacity * 100));
    var opacityVal = el('insp-opacity-val');
    if (opacityVal) opacityVal.textContent = Math.round(opacity * 100) + '%';

    var scene = getSceneData(sceneIndex);
    var evts = buildTimelineEvents(scene);
    var evt = evts.find(function (e) { return e.objectId === obj.id; });
    var startEl = el('insp-start');
    if (startEl && evt) startEl.textContent = formatTC(sceneStartOffset(sceneIndex) + evt.startMs);

    var visBtn = el('insp-visibility');
    if (visBtn) visBtn.classList.toggle('is-active', obj.visible !== false);
  }

  function finite(v) { var n = Number(v); return isFinite(n) ? n : null; }

  // Edit one property of the selected object — validation + undo + persist.
  function updateObjectProperty(objectId, props, label) {
    var sceneIndex = S.state.selectedScene;
    var obj = objectById(sceneIndex, objectId);
    if (!obj) return { ok: false, error: 'unknown-object' };
    var before = snapshotScene(sceneIndex);
    var problems = [];
    Object.keys(props).forEach(function (key) {
      var value = props[key];
      if (key === 'durationMs') {
        value = finite(value);
        if (value == null || value < 100) { problems.push('duration must be at least 0.1s'); return; }
        obj.durationMs = Math.round(value);
      } else if (key === 'drawOrder') {
        value = finite(value);
        if (value == null || value < 0) { problems.push('draw order must be a non-negative integer'); return; }
        obj.drawOrder = Math.max(0, Math.round(value));
      } else if (['x', 'y', 'w', 'h'].indexOf(key) !== -1) {
        value = finite(value);
        if (value == null || value < 0) { problems.push(key + ' must be a non-negative number'); return; }
        obj[key] = Math.round(value);
      } else if (key === 'rotation') {
        value = finite(value);
        if (value == null) { problems.push('rotation must be a number'); return; }
        obj.rotation = Math.max(-180, Math.min(180, Math.round(value)));
      } else if (key === 'opacity') {
        value = finite(value);
        if (value == null || value < 0 || value > 1) { problems.push('opacity must be between 0 and 1'); return; }
        obj.opacity = value;
      } else {
        obj[key] = value;
      }
    });
    if (problems.length) {
      App.toast('Rejected — ' + problems.join('; '), 'error');
      loadObjectInspector(sceneIndex, objectId);
      return { ok: false, error: problems.join('; ') };
    }
    var after = snapshotScene(sceneIndex);
    pushUndo(label || 'Edit ' + obj.name, before, after);
    renderCanvas(sceneIndex);
    renderTimeline();
    renderHierarchy(sceneIndex);
    persistScenes();
    App.toast(label || 'Object updated', 'success');
    return { ok: true };
  }

  function bindInspectorInputs() {
    var dur = el('insp-duration');
    if (dur) dur.addEventListener('change', function () {
      if (!S.state.selectedObjectId) return;
      updateObjectProperty(S.state.selectedObjectId, { durationMs: Number(dur.value) * 1000 }, 'Duration edit');
    });
    var order = el('insp-draw-order');
    if (order) order.addEventListener('change', function () {
      if (!S.state.selectedObjectId) return;
      updateObjectProperty(S.state.selectedObjectId, { drawOrder: Number(order.value) }, 'Draw order edit');
    });
    ['x', 'y', 'w', 'h'].forEach(function (k) {
      var input = el('insp-' + k);
      if (!input) return;
      input.addEventListener('change', function () {
        if (!S.state.selectedObjectId) return;
        var props = {};
        props[k] = Number(input.value);
        updateObjectProperty(S.state.selectedObjectId, props, 'Geometry edit (' + k.toUpperCase() + ')');
      });
    });
    var rot = el('insp-rotation');
    if (rot) rot.addEventListener('input', function () {
      var val = el('insp-rotation-val');
      if (val) val.textContent = rot.value + '°';
    });
    if (rot) rot.addEventListener('change', function () {
      if (!S.state.selectedObjectId) return;
      updateObjectProperty(S.state.selectedObjectId, { rotation: Number(rot.value) }, 'Rotation edit');
    });
    var op = el('insp-opacity');
    if (op) op.addEventListener('input', function () {
      var val = el('insp-opacity-val');
      if (val) val.textContent = op.value + '%';
    });
    if (op) op.addEventListener('change', function () {
      if (!S.state.selectedObjectId) return;
      updateObjectProperty(S.state.selectedObjectId, { opacity: Number(op.value) / 100 }, 'Opacity edit');
    });
    var layerUp = el('insp-layer-up');
    if (layerUp) layerUp.addEventListener('click', function () { reorderObject(1); });
    var layerDown = el('insp-layer-down');
    if (layerDown) layerDown.addEventListener('click', function () { reorderObject(-1); });
    var visBtn = el('insp-visibility');
    if (visBtn) visBtn.addEventListener('click', function () { toggleObjectVisibility(); });
  }

  /* ============================================================
   * WP5.6 — object operations (all undoable + persisted)
   * ============================================================ */
  function mutateScene(label, mutator) {
    var sceneIndex = S.state.selectedScene;
    var before = snapshotScene(sceneIndex);
    var result = mutator(getSceneData(sceneIndex));
    if (result === false) return { ok: false, error: 'no-op' };
    var after = snapshotScene(sceneIndex);
    pushUndo(label, before, after);
    renderCanvas(sceneIndex);
    renderTimeline();
    renderHierarchy(sceneIndex);
    persistScenes();
    App.toast(label, 'success');
    return { ok: true };
  }

  function insertObject() {
    return mutateScene('Insert object', function (scene) {
      var maxOrder = scene.objects.reduce(function (m, o) { return Math.max(m, o.drawOrder); }, -1);
      var obj = {
        id: mintObjectId(scene), name: 'New shape ' + (scene.objects.length + 1), type: 'rect',
        x: 80, y: 80, w: 120, h: 90, color: scene.accent,
        durationMs: 800, drawOrder: maxOrder + 1, visible: true, rotation: 0, opacity: 1
      };
      scene.objects.push(obj);
      S.state.selectedObjectId = obj.id;
      return true;
    });
  }

  function duplicateObject() {
    var id = S.state.selectedObjectId;
    if (!id) { App.toast('Select an object first', 'neutral'); return { ok: false }; }
    return mutateScene('Duplicate object', function (scene) {
      var obj = scene.objects.find(function (o) { return o.id === id; });
      if (!obj) return false;
      var copy = JSON.parse(JSON.stringify(obj));
      copy.id = mintObjectId(scene);
      copy.name = obj.name + ' (copy)';
      copy.x += 20; copy.y += 20;
      copy.drawOrder = scene.objects.reduce(function (m, o) { return Math.max(m, o.drawOrder); }, -1) + 1;
      scene.objects.push(copy);
      S.state.selectedObjectId = copy.id;
      return true;
    });
  }

  function deleteObject() {
    var id = S.state.selectedObjectId;
    if (!id) { App.toast('Select an object first', 'neutral'); return { ok: false }; }
    return mutateScene('Delete object', function (scene) {
      var idx = scene.objects.findIndex(function (o) { return o.id === id; });
      if (idx === -1) return false;
      scene.objects.splice(idx, 1);
      S.state.selectedObjectId = null;
      return true;
    });
  }

  function reorderObject(direction) {
    var id = S.state.selectedObjectId;
    if (!id) { App.toast('Select an object first', 'neutral'); return { ok: false }; }
    return mutateScene('Reorder object layer', function (scene) {
      var obj = scene.objects.find(function (o) { return o.id === id; });
      if (!obj) return false;
      var target = direction > 0 ? obj.drawOrder + 1 : obj.drawOrder - 1;
      if (target < 0) return false;
      var other = scene.objects.find(function (o) { return o.drawOrder === target && o.id !== obj.id; });
      if (other) other.drawOrder = obj.drawOrder;
      obj.drawOrder = target;
      return true;
    });
  }

  function toggleObjectVisibility() {
    var id = S.state.selectedObjectId;
    if (!id) { App.toast('Select an object first', 'neutral'); return { ok: false }; }
    return mutateScene('Toggle object visibility', function (scene) {
      var obj = scene.objects.find(function (o) { return o.id === id; });
      if (!obj) return false;
      obj.visible = (obj.visible === false) ? true : false;
      return true;
    });
  }

  /* ============================================================
   * WP5.6/UX-A07 — asset placement with stable placement IDs
   * The palette is STATIC trusted markup (no user input). Each
   * placement mints a persistent id prefixed 'place-' that survives
   * undo/redo, reload and persistence; removal rides deleteObject.
   * ============================================================ */
  var ASSET_PALETTE = [
    { id: 'asset-sun', name: 'Sun', cat: 'Nature', svg: '<circle cx="100" cy="100" r="42" fill="#F0B45B"/><g stroke="#F0B45B" stroke-width="8" stroke-linecap="round"><line x1="100" y1="28" x2="100" y2="52"/><line x1="100" y1="148" x2="100" y2="172"/><line x1="28" y1="100" x2="52" y2="100"/><line x1="148" y1="100" x2="172" y2="100"/><line x1="49" y1="49" x2="66" y2="66"/><line x1="134" y1="134" x2="151" y2="151"/><line x1="151" y1="49" x2="134" y2="66"/><line x1="66" y1="134" x2="49" y2="151"/></g>' },
    { id: 'asset-panel', name: 'Solar panel', cat: 'Energy', svg: '<rect x="30" y="60" width="140" height="90" rx="6" fill="#1a3a2a" stroke="#36C99A" stroke-width="6"/><line x1="30" y1="105" x2="170" y2="105" stroke="#36C99A" stroke-width="4"/><line x1="76" y1="60" x2="76" y2="150" stroke="#36C99A" stroke-width="4"/><line x1="124" y1="60" x2="124" y2="150" stroke="#36C99A" stroke-width="4"/><line x1="100" y1="150" x2="100" y2="178" stroke="#969CAB" stroke-width="6"/><line x1="70" y1="178" x2="130" y2="178" stroke="#969CAB" stroke-width="6"/>' },
    { id: 'asset-battery', name: 'Battery', cat: 'Energy', svg: '<rect x="44" y="56" width="112" height="88" rx="10" fill="#EF6B73" opacity="0.85"/><rect x="156" y="80" width="14" height="40" rx="4" fill="#EF6B73"/><text x="100" y="110" text-anchor="middle" font-family="Inter" font-size="26" font-weight="700" fill="#0B0D12">kWh</text>' },
    { id: 'asset-cloud', name: 'Cloud', cat: 'Nature', svg: '<path d="M60 130 a28 28 0 0 1 8 -55 a36 36 0 0 1 68 -10 a30 30 0 0 1 14 58 z" fill="#9B8AFF" opacity="0.8"/><line x1="80" y1="140" x2="72" y2="162" stroke="#969CAB" stroke-width="6" stroke-linecap="round"/><line x1="112" y1="140" x2="104" y2="162" stroke="#969CAB" stroke-width="6" stroke-linecap="round"/>' },
    { id: 'asset-house', name: 'Household', cat: 'Scene', svg: '<path d="M40 100 L100 44 L160 100 Z" fill="#7568F5" opacity="0.85"/><rect x="56" y="100" width="88" height="62" rx="4" fill="#151821" stroke="#292D37" stroke-width="4"/><rect x="88" y="120" width="24" height="42" rx="3" fill="#36C99A"/>' },
    { id: 'asset-arrow', name: 'Energy flow', cat: 'Diagram', svg: '<line x1="30" y1="100" x2="150" y2="100" stroke="#36C99A" stroke-width="10" stroke-linecap="round"/><path d="M150 100 L122 82 L122 118 Z" fill="#36C99A"/>' }
  ];

  function assetById(assetId) {
    return ASSET_PALETTE.find(function (a) { return a.id === assetId; }) || null;
  }

  function mintPlacementId(scene) {
    var id = 'place-' + Math.random().toString(36).slice(2, 8);
    while (scene.objects.some(function (o) { return o.id === id; })) {
      id = 'place-' + Math.random().toString(36).slice(2, 8);
    }
    return id;
  }

  // Place a palette asset onto the current scene as a real model object.
  // The placement id is stable: it is stored on the object, rendered into
  // the hierarchy/canvas data attributes, persisted, and restored on boot.
  function placeAsset(assetId) {
    var asset = assetById(assetId);
    if (!asset) return { ok: false, error: 'unknown-asset' };
    var placementId = null;
    var result = mutateScene('Place asset: ' + asset.name, function (scene) {
      var maxOrder = scene.objects.reduce(function (m, o) { return Math.max(m, o.drawOrder); }, -1);
      var obj = {
        id: mintPlacementId(scene), name: asset.name + ' (asset)', type: 'asset', assetId: asset.id,
        x: 120, y: 120, w: 150, h: 110, durationMs: 1200, drawOrder: maxOrder + 1,
        visible: true, rotation: 0, opacity: 1, svg: asset.svg
      };
      scene.objects.push(obj);
      placementId = obj.id;
      S.state.selectedObjectId = obj.id;
      return true;
    });
    if (result.ok && placementId) {
      App.toast('Asset placed — ' + placementId, 'success');
      return { ok: true, placementId: placementId };
    }
    return result;
  }

  function renderAssetPalette() {
    var grid = el('assetPaletteGrid');
    if (!grid) return;
    var html = [];
    ASSET_PALETTE.forEach(function (a) {
      html.push('<button class="asset-palette__item" data-asset-id="' + esc(a.id) + '" aria-label="Place asset ' + esc(a.name) + '" title="' + esc(a.name) + ' · ' + esc(a.cat) + '">' +
        '<svg viewBox="0 0 200 200" aria-hidden="true">' + a.svg + '</svg>' +
        '<span>' + esc(a.name) + '</span>' +
        '</button>');
    });
    grid.innerHTML = html.join('');
  }

  function openAssetPicker() {
    var m = el('assetPickerModal');
    if (!m) return;
    renderAssetPalette();
    m.hidden = false;
    var first = m.querySelector('button[data-asset-id]');
    if (first) first.focus();
  }

  function closeAssetPicker() {
    var m = el('assetPickerModal');
    if (m) m.hidden = true;
  }

  function bindAssetPicker() {
    var btn = el('assetPlaceBtn');
    if (btn) btn.addEventListener('click', function () { openAssetPicker(); });
    var grid = el('assetPaletteGrid');
    if (grid) grid.addEventListener('click', function (e) {
      var item = e.target.closest('button[data-asset-id]');
      if (!item) return;
      var res = placeAsset(item.getAttribute('data-asset-id'));
      if (res.ok) closeAssetPicker();
    });
    var m = el('assetPickerModal');
    if (m) {
      m.addEventListener('click', function (e) { if (e.target === m) closeAssetPicker(); });
      var closeBtn = m.querySelector('[data-close-asset-picker]');
      if (closeBtn) closeBtn.addEventListener('click', function () { closeAssetPicker(); });
    }
  }

  function bindObjectOpButtons() {
    var insert = el('objInsertBtn');
    if (insert) insert.addEventListener('click', function () { insertObject(); });
    var dup = el('objDuplicateBtn');
    if (dup) dup.addEventListener('click', function () { duplicateObject(); });
    var del = el('objDeleteBtn');
    if (del) del.addEventListener('click', function () { deleteObject(); });
    var vis = el('objVisibilityBtn');
    if (vis) vis.addEventListener('click', function () { toggleObjectVisibility(); });
    bindAssetPicker();
  }

  // Escape closes the asset picker (no trap needed — a lightweight picker,
  // but Escape must never leave it stuck open).
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      var m = el('assetPickerModal');
      if (m && !m.hidden) closeAssetPicker();
    }
  });

  /* ============================================================
   * WP5.8 — explicitly mocked AI correction proposals
   * ============================================================ */
  var AI_PROPOSALS = [
    {
      id: 'ai-1', problem: 'Text opacity too low for readability', sceneIndex: 1, objectId: 'obj-label',
      original: { opacity: 0.4 }, proposed: { opacity: 0.9 },
      explanation: 'Increasing text opacity to 0.9 improves contrast and readability at 1080p. (Mock proposal — no model is called.)',
      affectedStages: ['drawing', 'review']
    },
    {
      id: 'ai-2', problem: 'Drawing duration too short for comprehension', sceneIndex: 2, objectId: 'obj-cc-label',
      original: { durationMs: 600 }, proposed: { durationMs: 1200 },
      explanation: 'Doubling the label duration from 600ms to 1200ms gives viewers more time to read the annotation. (Mock proposal — no model is called.)',
      affectedStages: ['drawing', 'voice', 'review']
    }
  ];

  function applyAIProposal(proposalId) {
    var proposal = AI_PROPOSALS.find(function (p) { return p.id === proposalId; });
    if (!proposal) return { ok: false };
    var sceneIndex = proposal.sceneIndex;
    if (sceneIndex >= SCENE_DATA.length) return { ok: false, error: 'scene-out-of-range' };
    var scene = getSceneData(sceneIndex);
    var obj = scene.objects.find(function (o) { return o.id === proposal.objectId; });
    if (!obj) return { ok: false, error: 'unknown-object' };
    var before = snapshotScene(sceneIndex);
    Object.keys(proposal.proposed).forEach(function (key) { obj[key] = proposal.proposed[key]; });
    var after = snapshotScene(sceneIndex);
    pushUndo('AI: ' + proposal.problem, before, after);
    renderCanvas(sceneIndex);
    renderTimeline();
    persistScenes();
    invalidateStages(proposal.affectedStages);
    App.toast('AI correction applied: ' + proposal.problem, 'success');
    return { ok: true };
  }

  function rejectAIProposal(proposalId) {
    var proposal = AI_PROPOSALS.find(function (p) { return p.id === proposalId; });
    if (!proposal) return { ok: false };
    // Rejecting mutates NOTHING — model state is untouched.
    App.toast('AI correction rejected — no changes made', 'neutral');
    return { ok: true, rejected: proposal.id };
  }

  function invalidateStages(stages) {
    (stages || []).forEach(function (stageId) {
      var stageEl = document.querySelector('.stage[data-stage="' + stageId + '"]');
      if (stageEl) {
        stageEl.classList.remove('is-done');
        stageEl.classList.add('is-outdated');
      }
    });
  }

  /* ============================================================
   * Overrides of the Studio binds (the single binding point)
   * ============================================================ */
  // WP5.8: the AI modal buttons now route through the REAL proposals —
  // accept mutates the model (undoable + persisted), reject mutates nothing.
  S.acceptCorrection = function () {
    var res = applyAIProposal('ai-1');
    if (S.closeModal) S.closeModal();
    if (res.ok) S.markOutdated();
  };
  S.rejectCorrection = function () {
    rejectAIProposal('ai-1');
    if (S.closeModal) S.closeModal();
  };

  S.bindToolbar = function () {
    var play = el('playBtn');
    if (play) play.addEventListener('click', function () { togglePlayback(); });
    var undoBtn = el('undoBtn');
    if (undoBtn) undoBtn.addEventListener('click', function () { undo(); });
    var redoBtn = el('redoBtn');
    if (redoBtn) redoBtn.addEventListener('click', function () { redo(); });
    var ai = el('aiBtn');
    if (ai) ai.addEventListener('click', function () { if (S.openModal) S.openModal(); });
  };

  S.bindSceneList = function () { renderSceneList(); };

  S.bindHierarchy = function () { renderHierarchy(S.state.selectedScene); };

  // The real timeline behavior: mode toggle, playhead drag, click-to-seek.
  // (studio.js's mock playhead with the hardcoded 78s total is replaced.)
  S.bindTimeline = function () {
    var modeBtns = document.querySelectorAll('#timelineMode .segmented__btn');
    modeBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        modeBtns.forEach(function (b) { b.classList.remove('is-active'); });
        btn.classList.add('is-active');
        var mode = btn.getAttribute('data-mode');
        S.state.timelineMode = mode;
        if (typeof S.renderTimelineMode === 'function') S.renderTimelineMode(mode);
        App.toast('Switched to ' + (mode === 'guided' ? 'guided sequence' : 'advanced timeline') + ' mode', 'neutral');
      });
    });

    var playhead = el(DOM.playhead);
    var tracks = el(DOM.tracks);
    if (playhead && tracks) {
      var handle = playhead.querySelector('.tl-playhead__handle');
      var dragging = false;
      var positionFromClientX = function (clientX) {
        var rect = tracks.getBoundingClientRect();
        var usable = rect.width - 120; // the label column consumes the first 120px
        var pct = ((clientX - rect.left - 120) / (usable > 0 ? usable : rect.width)) * 100;
        return Math.max(0, Math.min(100, pct)) / 100 * totalDurationMs;
      };
      if (handle) handle.addEventListener('mousedown', function (e) { dragging = true; e.preventDefault(); });
      document.addEventListener('mousemove', function (e) { if (dragging) seekTo(positionFromClientX(e.clientX)); });
      document.addEventListener('mouseup', function () { dragging = false; });
      tracks.addEventListener('click', function (e) {
        if (e.target === tracks || (e.target.classList && e.target.classList.contains('tl-track-area'))) {
          seekTo(positionFromClientX(e.clientX));
        }
      });
    }
  };

  // Boot: identity gate has already admitted this page; load persisted
  // per-project scenes when present, then render every model surface.
  var origInit = S.init.bind(S);
  S.init = function () {
    origInit();
    loadProjectScenes();
    // UX-02-FI-R3 FIX: the static Studio.state boots selectedScene=2. On a
    // project with fewer scenes (a fresh starter scene) that rendered an
    // incoherent "SCENE 3 / 1" canvas and head. Clamp the selection into
    // the loaded model's range before any render.
    if (!(S.state.selectedScene < SCENE_DATA.length)) S.state.selectedScene = 0;
    totalDurationMs = computeTotalDuration();
    renderSceneList();
    selectSceneUI(S.state.selectedScene, { silent: true });
    renderTimeline();
    bindInspectorInputs();
    bindObjectOpButtons();
    updateUndoRedoButtons();
    updateTimecode(playbackPosition);
  };

  // Keyboard: ⌘Z / Ctrl+Z undo, ⌘⇧Z / Ctrl+Shift+Z redo (Space is bound
  // by studio.js to the play button).
  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.target.matches('input, textarea, select')) {
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
    }
  });

  /* ============================================================
   * Public interface (for tests and the operator console)
   * ============================================================ */
  global.StudioInteractions = {
    SCENE_DATA: SCENE_DATA,
    buildTimelineEvents: buildTimelineEvents,
    getSceneData: getSceneData,
    sceneCount: sceneCount,
    projectContext: projectContext,
    selectScene: selectScene,
    selectSceneUI: selectSceneUI,
    selectObject: selectObject,
    renderCanvas: renderCanvas,
    renderTimeline: renderTimeline,
    renderHierarchy: renderHierarchy,
    renderSceneList: renderSceneList,
    loadObjectInspector: loadObjectInspector,
    updateObjectProperty: updateObjectProperty,
    insertObject: insertObject,
    duplicateObject: duplicateObject,
    deleteObject: deleteObject,
    reorderObject: reorderObject,
    toggleObjectVisibility: toggleObjectVisibility,
    placeAsset: placeAsset,
    ASSET_PALETTE: ASSET_PALETTE,
    openAssetPicker: openAssetPicker,
    closeAssetPicker: closeAssetPicker,
    togglePlayback: togglePlayback,
    seekTo: seekTo,
    undo: undo,
    redo: redo,
    pushUndo: pushUndo,
    applyAIProposal: applyAIProposal,
    rejectAIProposal: rejectAIProposal,
    invalidateStages: invalidateStages,
    computeTotalDuration: computeTotalDuration,
    persistScenes: persistScenes,
    playbackPosition: playbackPositionMs,
    isPlaying: isPlaying,
    undoCount: function () { return undoStack.length; },
    redoCount: function () { return redoStack.length; },
    selectedObjectId: function () { return S.state.selectedObjectId; }
  };
})(window);
