/* Production brief behavior — UX-02-FI-A-R (FIA-04)
   The Whiteboard brief is a continuity link in the chain
   creation → brief → drawing studio. The old page navigated to
   drawing-studio.html with a bare inline onclick, DISCARDING the lane and
   project identity passed by the creation page. Now:
   - ?lane= / ?project= are read at boot and identity is resolved through the
     ONE authoritative resolver (UxState.resolveProjectIdentity);
   - a non-Whiteboard lane param never opens this Whiteboard brief — it is
     redirected to its own lane entry state;
   - a valid Whiteboard identity is displayed and CARRIED into the studio
     route (drawing-studio.html?lane=whiteboard&project=<id>);
   - an unresolvable project id gets an explicit safe state (no silent
     benchmark fallback);
   - no params at all is the labelled benchmark demo (studio entered without
     an identity, exactly as before for direct demo entries).
   This corrective package does NOT refactor the full brief state model —
   only identity continuity (FIA-04 scope). */

(function () {
  'use strict';

  function qsGet(name) {
    return new URLSearchParams(window.location.search).get(name);
  }

  function navigate(url) {
    if (window.App && typeof App.navigate === 'function') { App.navigate(url); return true; }
    return false;
  }

  function laneEntryRoute(laneId, projectId) {
    return 'lane-overview.html?lane=' + encodeURIComponent(laneId) + (projectId ? ('&project=' + encodeURIComponent(projectId)) : '');
  }
  function studioRoute(projectId) {
    return 'drawing-studio.html?lane=whiteboard' + (projectId ? ('&project=' + encodeURIComponent(projectId)) : '');
  }

  function setBadge(text, tone) {
    const badge = document.getElementById('briefProjectBadge');
    if (!badge) return;
    badge.hidden = false;
    badge.textContent = text;
    badge.className = 'badge ' + (tone || 'badge--neutral');
  }

  function blockGenerate(message) {
    const gen = document.getElementById('generateBtn');
    if (gen) {
      gen.disabled = true;
      gen.title = message;
      gen.style.opacity = '0.55';
      gen.style.cursor = 'not-allowed';
    }
    setBadge(message, 'badge--error');
  }

  function showSafeBanner(message, hint) {
    const host = document.querySelector('.page--brief') || document.getElementById('main');
    if (!host) return;
    const note = document.createElement('div');
    note.setAttribute('data-brief-safe-state', 'true');
    note.style.cssText = 'display:flex;flex-direction:column;gap:8px;padding:14px 18px;margin:0 0 16px;border:1px solid rgba(239,107,115,0.4);background:rgba(239,107,115,0.07);border-radius:12px;font-size:13px';
    const strong = document.createElement('strong');
    strong.textContent = message;
    strong.style.color = 'var(--text)';
    const span = document.createElement('span');
    span.textContent = hint || '';
    span.style.color = 'var(--text-secondary)';
    const row = document.createElement('div');
    row.className = 'row row--gap-2';
    const backToCreate = document.createElement('a');
    backToCreate.className = 'btn btn--secondary btn--sm';
    backToCreate.textContent = 'Back to Create';
    backToCreate.href = 'create-production.html';
    const toLibrary = document.createElement('a');
    toLibrary.className = 'btn btn--ghost btn--sm';
    toLibrary.textContent = 'Open the library';
    toLibrary.href = 'ux-02/production-library.html';
    row.appendChild(backToCreate);
    row.appendChild(toLibrary);
    note.appendChild(strong);
    note.appendChild(span);
    note.appendChild(row);
    host.insertBefore(note, host.firstChild);
  }

  // The resolved routing decision for the Generate button.
  let STUDIO_TARGET = studioRoute(''); // benchmark demo default (no identity)
  let STUDIO_ENABLED = true;

  document.addEventListener('DOMContentLoaded', () => {
    // ---------- Identity continuity (FIA-04) ----------
    const laneParam = qsGet('lane');
    const projectParam = (qsGet('project') || '').trim();

    if (window.UxState && typeof UxState.resolveProjectIdentity === 'function') {
      if (laneParam && laneParam !== 'whiteboard') {
        if (UxState.isLane(laneParam)) {
          // This brief is the WHITEBOARD lane's stage — a non-Whiteboard lane
          // param never opens it. Honest redirect to that lane's entry state.
          const pid = projectParam || '';
          setBadge('Redirecting — ' + laneParam + ' uses the lane overview, not the Whiteboard brief', 'badge--warning');
          STUDIO_ENABLED = false;
          blockGenerate('Non-Whiteboard lane — redirected');
          navigate(laneEntryRoute(laneParam, pid));
          return; // page is leaving; skip the rest of the boot
        }
        showSafeBanner(
          '"' + laneParam + '" is not a valid production lane',
          'Valid lanes: classic, story, whiteboard, graphics2d, character, slides, advertisement, podcast.'
        );
        blockGenerate('Invalid lane parameter');
        STUDIO_ENABLED = false;
      } else if (projectParam) {
        const identity = UxState.resolveProjectIdentity(projectParam);
        if (!identity.exists) {
          showSafeBanner(
            'Project identity "' + projectParam + '" could not be verified',
            'The brief will not silently continue into the drawing studio for an unknown project. Reopen the project from the library or start a new production.'
          );
          blockGenerate('Unknown project identity');
          STUDIO_ENABLED = false;
        } else if (!identity.isWhiteboard) {
          // A real non-Whiteboard project was pointed at the Whiteboard brief.
          setBadge('Redirecting — "' + identity.name + '" is a ' + identity.lane.label + ' project', 'badge--warning');
          blockGenerate('Non-Whiteboard project — redirected');
          STUDIO_ENABLED = false;
          navigate(laneEntryRoute(identity.lane.id, identity.id));
          return;
        } else {
          // Valid Whiteboard identity — display it and CARRY it forward.
          setBadge('Project: ' + identity.name + ' · ' + identity.id, 'badge--neutral');
          STUDIO_TARGET = studioRoute(identity.id);
        }
      } else {
        setBadge('No project identity — benchmark demo', 'badge--neutral');
      }
    } else {
      setBadge('Workspace state unavailable — demo mode', 'badge--warning');
    }

    // ---------- Audience + objective chips — single-select per group ----------
    document.querySelectorAll('.chips').forEach(group => {
      group.querySelectorAll('.chip').forEach(chip => {
        chip.addEventListener('click', () => {
          group.querySelectorAll('.chip').forEach(c => {
            c.classList.remove('is-active');
            c.setAttribute('aria-checked', 'false');
          });
          chip.classList.add('is-active');
          chip.setAttribute('aria-checked', 'true');
        });
      });
    });

    // Ratio cards — single select
    const ratioGroup = document.querySelector('.ratio-grid');
    if (ratioGroup) {
      ratioGroup.querySelectorAll('.ratio-card').forEach(card => {
        card.addEventListener('click', () => {
          ratioGroup.querySelectorAll('.ratio-card').forEach(c => {
            c.classList.remove('is-active');
            c.setAttribute('aria-checked', 'false');
          });
          card.classList.add('is-active');
          card.setAttribute('aria-checked', 'true');
        });
      });
    }

    // Duration slider ↔ input sync
    const dur = document.getElementById('durationInput');
    const rng = document.getElementById('durationRange');
    if (dur && rng) {
      const sync = (v) => {
        dur.value = v;
        rng.value = v;
        updateSummaryDuration(v);
      };
      dur.addEventListener('input', () => sync(Math.min(+dur.value, +rng.max)));
      rng.addEventListener('input', () => sync(rng.value));
    }

    // Idea char counter
    const idea = document.getElementById('ideaInput');
    const counter = document.getElementById('ideaCount');
    if (idea && counter) {
      const update = () => {
        const n = idea.value.length;
        const secs = Math.round(n / 5.6);
        counter.textContent = `${n} chars · ~${secs} s narration`;
      };
      idea.addEventListener('input', update);
      update();
    }

    // Suggestion "Apply" buttons
    document.querySelectorAll('.suggestion .btn--ghost').forEach(btn => {
      btn.addEventListener('click', () => {
        btn.textContent = 'Applied';
        btn.classList.remove('btn--ghost');
        btn.classList.add('btn--secondary');
        btn.disabled = true;
        App.toast('Suggestion applied to brief', 'success');
      });
    });

    // Generate — the ONLY navigation out of the brief, carrying identity.
    const gen = document.getElementById('generateBtn');
    if (gen) {
      gen.addEventListener('click', () => {
        if (!STUDIO_ENABLED) return;
        App.toast('Generating teaching plan…', 'neutral');
        if (!navigate(STUDIO_TARGET)) {
          // Honest degraded failure — the shared shell is missing.
          setBadge('Navigation shell unavailable — draft preserved, reload to continue', 'badge--error');
          App.toast('Navigation shell unavailable', 'error');
        }
      });
    }

    function updateSummaryDuration(v) {
      const dd = document.querySelector('.summary__row:nth-child(2) dd');
      if (dd) dd.textContent = `${v} s`;
    }
  });
})();
