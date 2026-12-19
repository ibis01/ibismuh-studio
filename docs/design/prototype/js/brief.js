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

  function studioRoute(projectId) {
    return 'drawing-studio.html?lane=whiteboard' + (projectId ? ('&project=' + encodeURIComponent(projectId)) : '');
  }

  // WP2 — honest content ownership. The solar idea text, the solar
  // attachments and the solar director prompt are the BENCHMARK DEMO
  // project's fixture (library:p01). For any other project identity they
  // are hidden/blanked and replaced by an explicit deferred note — the
  // solar fixture is never presented as another project's own content.
  function neutralizeSolarDefaults(identity) {
    const idea = document.getElementById('ideaInput');
    if (idea) {
      idea.value = '';
      idea.placeholder = 'Describe the idea for "' + identity.name + '" — no stored brief content yet (persisted store arrives in UX-02-FI-B).';
      idea.dispatchEvent(new Event('input', { bubbles: true }));
    }
    document.querySelectorAll('[data-solar-content]').forEach(el => { el.hidden = true; el.style.display = 'none'; });
    const deferredNote = document.querySelector('[data-deferred-note]');
    if (deferredNote) deferredNote.hidden = false;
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
    // ---------- Identity continuity (FIA-04 / WP3 single admission policy) ----------
    const laneParam = qsGet('lane');
    const projectParam = (qsGet('project') || '').trim();
    const hasState = window.UxState && typeof UxState.resolveProjectIdentity === 'function'
      && typeof UxState.admitProjectToLane === 'function';

    if (!hasState) {
      // Shared state missing — the brief NEVER silently initializes a
      // benchmark for a project-specific request (WP3). No project param:
      // labelled degraded demo; WITH a project param: explicit safe state.
      if (projectParam) {
        showSafeBanner(
          'Workspace state unavailable',
          'The shared workspace state module failed to load, so project identity "' + projectParam + '" cannot be verified. No brief was opened for it.'
        );
        blockGenerate('Workspace state unavailable');
        STUDIO_ENABLED = false;
      } else {
        setBadge('Workspace state unavailable — demo mode', 'badge--warning');
      }
    } else {
      // ONE admission policy for every page (WP3).
      const admission = UxState.admitProjectToLane('whiteboard', laneParam, projectParam);

      if (admission.decision === 'redirect') {
        if (admission.reason === 'wrong-lane' && admission.identity) {
          setBadge('Redirecting — "' + admission.identity.name + '" is a ' + admission.identity.lane.label + ' project', 'badge--warning');
        } else if (admission.reason === 'lane-param-mismatch' && admission.identity) {
          setBadge('Redirecting — link lane contradicts "' + admission.identity.name + '" (' + admission.identity.lane.label + ')', 'badge--warning');
        } else if (admission.lane) {
          setBadge('Redirecting — ' + admission.lane.id + ' uses the lane overview, not the Whiteboard brief', 'badge--warning');
        }
        STUDIO_ENABLED = false;
        blockGenerate('Redirected by admission policy');
        navigate(admission.redirectRoute);
        return; // page is leaving; skip the rest of the boot
      }

      if (admission.decision === 'safe-state') {
        if (admission.reason === 'ambiguous-identity') {
          const names = admission.candidates.map(c => c.canonicalId + ' — ' + c.name + ' (' + c.laneLabel + ')').join(' · ');
          showSafeBanner(
            'Ambiguous legacy project reference "' + projectParam + '"',
            'This legacy id exists in more than one project family (' + names + '). The brief will not guess. Reopen the project from the library, which links the globally unique canonical id.'
          );
        } else if (admission.reason === 'unknown-project') {
          showSafeBanner(
            'Project identity "' + projectParam + '" could not be verified',
            'The brief will not silently continue into the drawing studio for an unknown project. Reopen the project from the library or start a new production.'
          );
        } else if (admission.reason === 'invalid-lane') {
          showSafeBanner(
            '"' + laneParam + '" is not a valid production lane',
            'Valid lanes: classic, story, whiteboard, graphics2d, character, slides, advertisement, podcast.'
          );
        } else {
          showSafeBanner('Workspace state unavailable', 'Project identity cannot be verified, so no brief content was opened.');
        }
        blockGenerate(admission.reason);
        STUDIO_ENABLED = false;
      } else if (admission.reason === 'project') {
        const identity = admission.identity;
        setBadge('Project: ' + identity.name + ' · ' + identity.canonicalId, 'badge--neutral');
        STUDIO_TARGET = studioRoute(identity.canonicalId);
        // ---------- WP2: honest content ownership ----------
        // The prefilled solar idea, the solar attachments and the solar
        // director prompt belong to the ONE benchmark demo project
        // (library:p01). Any other project gets an honest empty/deferred
        // brief state — never the solar fixture presented as its own.
        if (!identity.isBenchmarkDemo) {
          neutralizeSolarDefaults(identity);
        }
      } else if (admission.reason === 'lane-only') {
        setBadge('No project identity — ' + admission.lane.label + ' lane entry', 'badge--neutral');
      } else { // benchmark-demo
        setBadge('No project identity — benchmark demo', 'badge--neutral');
      }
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
