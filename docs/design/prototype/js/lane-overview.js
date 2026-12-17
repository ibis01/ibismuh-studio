/* ==========================================================================
   Lane overview behavior — UX-02-FI-A (task A4) + UX-02-FI-A-R (FIA-05)
   Reads ?lane= and ?project=, validates the lane against the canonical
   registry, and renders an honest lane-specific entry state:
     - lane identity (icon, title, label, description, bestFor)
     - lane production purpose (distinct from content purpose)
     - engine capability facts (renderMode, workspace, aspects, fps, status)
     - availability: what the prototype supports now vs what is deferred
   Whiteboard renders its seven-stage workflow summary and routes to its
   dedicated brief; the other seven lanes render their entry state without
   entering the Whiteboard editor. No non-Whiteboard lane routes into
   drawing-studio.html.
   FIA-05: the Project identity card shows a title ONLY when the stored
   pending draft matches BOTH the requested project id AND the requested
   lane. Missing, stale, invalid or mismatched pending data renders an
   explicit honest line — another project's title is never displayed (the
   two-consecutive-creations case is covered by the FI-A-R test suite).
   All dynamic text is written via textContent / safe element construction —
   no innerHTML interpolation of untrusted values (safe rendering, UX-A08).
   ========================================================================== */

(function () {
  'use strict';

  // Lane production purposes (distinct from content purpose). Aligned to the
  // UX-02-FI-A lane-specific product identity (handover §11) and the
  // production contract LANE_UI_META_BASE.
  const LANE_PURPOSES = {
    classic: {
      heading: 'Narration-led production',
      points: [
        'Script development with AI-assisted narration writing.',
        'Voice direction and narration performance.',
        'Supporting visuals and a cover image package.',
        'Delivery through the classic compositor render path.'
      ]
    },
    story: {
      heading: 'Scene-based storytelling',
      points: [
        'Scene-by-scene script and visual continuity.',
        'AI-painted image direction per scene.',
        'Camera movement (Ken Burns pans and zooms).',
        'Narration, music and a full cinematic timeline.'
      ]
    },
    whiteboard: {
      heading: 'Progressive whiteboard illustration',
      points: [
        'Teaching structure and semantic drawing order.',
        'Hand behavior and drawing timing.',
        'Camera direction within the drawing workspace.',
        'Seven-stage workflow: brief → script → storyboard → drawing → voice → review → render.'
      ]
    },
    graphics2d: {
      heading: '2D motion graphics composition',
      points: [
        'Graphic composition and animated elements.',
        'Counters, bar charts, icons and kinetic titles.',
        'Timing, transitions and motion behavior.',
        'Declarative doc rendered natively at $0 (no image generation).'
      ]
    },
    character: {
      heading: 'Character performance',
      points: [
        'Character identity and casting.',
        'Performance and dialogue staging.',
        'Scene continuity with the native rig channel.',
        'Storyboard-art fallback when no rig is attached.'
      ]
    },
    slides: {
      heading: 'Keynote slide deck',
      points: [
        'Presentation structure and slide layouts.',
        'Visual hierarchy and kinetic typography.',
        'Transitions and narration.',
        'Vertical 9:16 geometry for Shorts and Reels.'
      ]
    },
    advertisement: {
      heading: 'Spotlight advertisement',
      points: [
        'Product or service brief, audience and hook.',
        'Value proposition and evidence shots.',
        'Branding, offer and call to action.',
        'Rendered natively at $0 on the graphics substrate.'
      ]
    },
    podcast: {
      heading: 'Conversation podcast',
      points: [
        'Show identity, hosts and speakers.',
        'Conversation segments and speaker turns.',
        'Voice/audio through the shared TTS stack.',
        'Speaker cards and a waveform visualizer compiled from the real audio.'
      ]
    }
  };

  function qsParam(name) {
    const params = new URLSearchParams(window.location.search);
    return params.get(name);
  }

  function el(tag, opts) {
    const node = document.createElement(tag);
    opts = opts || {};
    if (opts.className) node.className = opts.className;
    if (opts.text != null) node.textContent = opts.text;
    if (opts.html) node.innerHTML = opts.html; // only for trusted static markup here
    return node;
  }

  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  function iconSvg(name, size) {
    if (typeof window.lucide === 'function') return window.lucide(name, size || 24);
    return '';
  }

  // ---- FIA-05 + WP3: project-scoped identity display ----
  // Returns the display verdict ONLY when the admission policy admits the
  // (lane, project) pair: the requested project id resolves (canonical or
  // unambiguous legacy), its lane matches the requested lane id, and the
  // legacy id is not ambiguous. Covers every shape of bad data:
  //   - missing pending draft            → 'none' (honest placeholder)
  //   - corrupt / invalid draft          → 'unmatched'
  //   - draft for a DIFFERENT project    → never displayed
  //   - draft whose lane ≠ requested lane → never displayed
  //   - ambiguous legacy id (p10..p14)   → 'ambiguous' with both candidates
  //   - fixture identity (shared/library) → the fixture's real name
  function projectTitleFor(projectId, laneId) {
    if (!projectId || !laneId) return { state: 'none' };
    if (!window.UxState || typeof UxState.resolveProjectIdentity !== 'function'
      || typeof UxState.admitProjectToLane !== 'function') return { state: 'no-state' };
    const admission = UxState.admitProjectToLane(laneId, laneId, projectId);
    if (admission.decision === 'safe-state' && admission.reason === 'ambiguous-identity') {
      return { state: 'ambiguous', candidates: admission.candidates };
    }
    if (admission.decision === 'safe-state') return { state: 'unmatched' };
    if (admission.decision === 'redirect') return { state: 'unmatched' };
    if (admission.reason !== 'project') return { state: 'none' };
    return { state: 'matched', identity: admission.identity };
  }

  function renderUnknown() {
    const hero = document.getElementById('laneHero');
    clear(hero);
    const wrap = el('div', { className: 'lane-error' });
    wrap.appendChild(el('strong', { text: 'No production type selected' }));
    wrap.appendChild(el('span', { text: 'Open the Create page and pick one of the eight canonical production types.' }));
    hero.appendChild(wrap);
    ['lanePurpose', 'laneAvailability', 'laneFacts', 'laneProject'].forEach(function (id) {
      clear(document.getElementById(id));
    });
    const cta = document.getElementById('laneCta');
    if (cta) {
      cta.textContent = '';
      cta.appendChild(document.createTextNode('Go to Create'));
      cta.onclick = function () { window.App.navigate('create-production.html'); };
    }
    document.getElementById('crumbLane').textContent = 'Unknown';
    document.getElementById('actionHint').textContent = 'No valid production type — pick one to continue';
  }

  function renderLane(lane, projectId) {
    const crumb = document.getElementById('crumbLane');
    crumb.textContent = lane.label;

    // ---- Hero ----
    const hero = document.getElementById('laneHero');
    clear(hero);
    const iconBox = el('div', { className: 'lane-hero__icon' });
    iconBox.innerHTML = iconSvg(lane.icon, 32);
    hero.appendChild(iconBox);
    const heroText = el('div');
    heroText.appendChild(el('div', { className: 'lane-hero__title', text: lane.title }));
    const labelLine = el('span', { className: 'lane-hero__label', text: 'lane: ' + lane.id + '  ·  renderMode: ' + lane.renderMode });
    heroText.appendChild(labelLine);
    heroText.appendChild(el('p', { className: 'lane-hero__desc', text: lane.description }));
    const best = el('span', { className: 'lane-hero__bestfor' });
    best.innerHTML = iconSvg('target', 12);
    best.appendChild(document.createTextNode(' Best for: ' + lane.bestFor));
    heroText.appendChild(best);
    hero.appendChild(heroText);

    // ---- Purpose ----
    const purposeCard = document.getElementById('lanePurpose');
    clear(purposeCard);
    const purpose = LANE_PURPOSES[lane.id] || { heading: lane.title, points: [] };
    purposeCard.appendChild(el('div', { className: 'card__title', text: purpose.heading }));
    const ul = el('ul', { className: 'fact-list' });
    purpose.points.forEach(function (p) {
      const li = el('li');
      const span = el('span', { className: 'fact-val', text: p });
      span.style.textAlign = 'left';
      span.style.flex = '1';
      li.appendChild(span);
      ul.appendChild(li);
    });
    purposeCard.appendChild(ul);

    // ---- Availability (honest prototype state) ----
    const availCard = document.getElementById('laneAvailability');
    clear(availCard);
    availCard.appendChild(el('div', { className: 'card__title', text: 'Prototype availability' }));

    if (lane.id === 'whiteboard') {
      const ok1 = availabilityRow('ok', 'check-circle', 'Full prototype workflow',
        'The seven-stage Whiteboard workflow is fully prototyped: brief, script, storyboard, drawing studio, voice, review and render.');
      availCard.appendChild(ok1);
      // Seven-stage chips
      const chips = el('div', { className: 'stage-chips' });
      (window.UxState ? window.UxState.stages() : []).forEach(function (s, i) {
        const chip = el('span', { className: 'stage-chip' });
        chip.innerHTML = iconSvg(s.icon, 12);
        chip.appendChild(el('span', { className: 'stage-chip__num', text: String(i + 1) }));
        chip.appendChild(document.createTextNode(' ' + s.label));
        chips.appendChild(chip);
      });
      availCard.appendChild(chips);
    } else {
      const okRow = availabilityRow('ok', 'check-circle', 'Lane identity & entry state',
        'This lane is registered, its engine is integrated, and its identity, purpose and capability facts are available here.');
      availCard.appendChild(okRow);
      const deferred = availabilityRow('deferred', 'clock',
        'Full specialized workflow — deferred',
        'The complete editor for this lane is designed in a later milestone (UX-07). This entry state does not open the Whiteboard editor and does not pretend the full workflow is available yet.');
      availCard.appendChild(deferred);
    }

    // ---- Capability facts ----
    const factsCard = document.getElementById('laneFacts');
    clear(factsCard);
    factsCard.appendChild(el('div', { className: 'card__title', text: 'Engine capability facts' }));
    const facts = el('ul', { className: 'fact-list' });
    function factRow(k, v) {
      const li = el('li');
      li.appendChild(el('span', { className: 'fact-key', text: k }));
      li.appendChild(el('span', { className: 'fact-val', text: v }));
      return li;
    }
    facts.appendChild(factRow('Production lane', lane.label + ' (' + lane.id + ')'));
    facts.appendChild(factRow('Render mode', lane.renderMode));
    facts.appendChild(factRow('Workspace', lane.workspace));
    facts.appendChild(factRow('Aspect ratios', lane.supportedAspects.join(', ')));
    facts.appendChild(factRow('Frame rates', lane.supportedFps.join(', ') + ' fps'));
    facts.appendChild(factRow('Engine status', lane.engineStatus));
    facts.appendChild(factRow('Prototype', lane.prototypeAvailability));
    factsCard.appendChild(facts);
    const note = el('p', { className: 'text-xs text-tertiary', text: lane.verificationNote });
    note.style.marginTop = '10px';
    note.style.lineHeight = '1.5';
    factsCard.appendChild(note);

    // ---- Project identity (FIA-05 + WP1/WP3: scoped, honest, canonical) ----
    const projCard = document.getElementById('laneProject');
    clear(projCard);
    projCard.appendChild(el('div', { className: 'card__title', text: 'Project identity' }));
    if (projectId) {
      const verdict = projectTitleFor(projectId, lane.id);
      const pFacts = el('ul', { className: 'fact-list' });
      const liT = el('li');
      liT.appendChild(el('span', { className: 'fact-key', text: 'Title' }));
      const pTitle = el('span', { className: 'fact-val' });
      if (verdict.state === 'matched') {
        pTitle.textContent = verdict.identity.name;
        pTitle.setAttribute('data-pending-title-state', 'matched');
      } else if (verdict.state === 'ambiguous') {
        pTitle.textContent = 'Ambiguous legacy id — candidates: '
          + verdict.candidates.map(function (c) { return c.canonicalId + ' (' + c.name + ')'; }).join(' · ')
          + ' — this page will not guess';
        pTitle.style.color = 'var(--warning, #F0B45B)';
        pTitle.setAttribute('data-pending-title-state', 'ambiguous');
      } else if (verdict.state === 'no-state') {
        pTitle.textContent = 'Workspace state unavailable — project identity cannot be verified';
        pTitle.style.color = 'var(--text-tertiary)';
        pTitle.setAttribute('data-pending-title-state', 'no-state');
      } else {
        pTitle.textContent = 'No matching production for this project id on this lane — missing, stale, wrong-lane or ambiguous data is never displayed';
        pTitle.style.color = 'var(--text-tertiary)';
        pTitle.setAttribute('data-pending-title-state', 'unmatched');
      }
      liT.appendChild(pTitle);
      pFacts.appendChild(liT);
      if (verdict.state === 'matched') {
        const liC = el('li');
        liC.appendChild(el('span', { className: 'fact-key', text: 'Canonical id' }));
        const cSpan = el('span', { className: 'fact-val' });
        cSpan.style.fontFamily = "'JetBrains Mono', monospace";
        cSpan.style.fontSize = 'var(--text-xs)';
        cSpan.textContent = verdict.identity.canonicalId;
        liC.appendChild(cSpan);
        pFacts.appendChild(liC);
      }
      const liP = el('li');
      liP.appendChild(el('span', { className: 'fact-key', text: 'Project id' }));
      const pidSpan = el('span', { className: 'fact-val' });
      pidSpan.style.fontFamily = "'JetBrains Mono', monospace";
      pidSpan.style.fontSize = 'var(--text-xs)';
      pidSpan.textContent = projectId;
      liP.appendChild(pidSpan);
      pFacts.appendChild(liP);
      const liL = el('li');
      liL.appendChild(el('span', { className: 'fact-key', text: 'Lane' }));
      liL.appendChild(el('span', { className: 'fact-val', text: lane.label }));
      pFacts.appendChild(liL);
      projCard.appendChild(pFacts);
    } else {
      projCard.appendChild(el('p', { className: 'text-xs text-tertiary', text: 'No project id was passed. The lane identity above is still valid; create from the Create page to carry a project id.' }));
    }

    // ---- Action bar / CTA ----
    const hint = document.getElementById('actionHint');
    const cta = document.getElementById('laneCta');
    clear(cta);
    if (lane.id === 'whiteboard') {
      hint.textContent = 'Opens the dedicated Whiteboard brief → drawing studio flow';
      cta.appendChild(document.createTextNode('Open Whiteboard brief '));
      cta.innerHTML = cta.innerHTML + iconSvg('arrow-right', 16);
      cta.onclick = function () {
        // WP1: carry the CANONICAL id when the project resolves on this lane.
        const verdict = projectId ? projectTitleFor(projectId, lane.id) : { state: 'none' };
        const routeId = (verdict.state === 'matched') ? verdict.identity.canonicalId : (projectId || '');
        const route = 'production-brief.html?lane=whiteboard&project=' + encodeURIComponent(routeId);
        window.App.navigate(route);
      };
    } else {
      hint.textContent = lane.label + ' lane — full editor arrives in a later milestone (UX-07)';
      cta.appendChild(document.createTextNode('Back to dashboard '));
      cta.innerHTML = cta.innerHTML + iconSvg('arrow-right', 16);
      cta.onclick = function () { window.App.navigate('dashboard.html'); };
    }
  }

  function availabilityRow(kind, iconName, title, body) {
    const row = el('div', { className: 'availability-row availability-row--' + kind });
    const ic = el('span', { className: 'availability-row__icon' });
    ic.innerHTML = iconSvg(iconName, 18);
    if (kind === 'ok') ic.style.color = 'var(--success)';
    else ic.style.color = 'var(--warning)';
    row.appendChild(ic);
    const b = el('div', { className: 'availability-row__body' });
    b.appendChild(el('strong', { text: title }));
    b.appendChild(el('span', { text: body }));
    row.appendChild(b);
    return row;
  }

  function boot() {
    const laneId = qsParam('lane');
    const projectId = qsParam('project');
    if (!window.UxState || typeof window.UxState.laneById !== 'function') {
      renderUnknown();
      return;
    }
    if (!laneId || !window.UxState.isLane(laneId)) {
      renderUnknown();
      return;
    }
    const lane = window.UxState.laneById(laneId);
    if (!lane) { renderUnknown(); return; }
    renderLane(lane, projectId);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
