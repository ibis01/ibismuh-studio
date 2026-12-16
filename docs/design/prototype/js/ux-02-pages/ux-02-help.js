/* Page-specific behavior for ux-02-help — UX-02-FI-A (A5/A6)
   The help centre now documents ALL EIGHT canonical production lanes from
   UxState.LANE_REGISTRY. The Whiteboard seven-stage walkthrough stays (it is
   the lane's real workflow), but is explicitly scoped to the Whiteboard lane
   and is no longer presented as the product-wide process. */
const STAGE_DESC = {
      brief:      'Capture the title, audience, tone and target duration. The brief is the contract every later stage reads.',
      script:     'Generate or write the narration script and the teaching plan (beats per scene). Approval is required before storyboarding.',
      storyboard: 'Derive scene-level visual plans from the approved script. Each scene gets a focus rect and a beat schedule.',
      drawing:    'Compose and draw each scene. Camera direction lives here — focus rect, travel, arrival hold.',
      voice:      'Anchor narration to the beat windows. TTS provider selected per project; fallback chain active.',
      review:     'Quality control. Review the rendered frames for parity, capability evidence and admission diagnostics.',
      render:     'Encode the final video at the configured resolution, FPS and format. Deliver via the Render & Delivery Center.'
    };

    // All eight lanes, rendered from the canonical registry (single source).
    function renderLanes() {
      const grid = document.getElementById('lane-grid');
      if (!grid) return;
      const lanes = UxState.laneRegistry();
      grid.innerHTML = lanes.map(l => `
        <div class="format-card-mini" data-lane="${l.id}">
          <div class="format-card-mini__head">
            <div class="format-card-mini__name"><i data-lucide="${l.icon}" data-size="14"></i> ${l.label}</div>
            <span class="badge badge--neutral">${l.prototypeAvailability === 'full-prototype' ? 'Full prototype' : 'Entry state'}</span>
          </div>
          <div class="format-card-mini__desc">${l.description}</div>
          <div class="format-card-mini__use">Use case: ${l.bestFor}</div>
        </div>`).join('');
      renderIcons(grid);
    }

    function renderStages() {
      const list = document.getElementById('stages-list');
      if (!list) return;
      list.innerHTML = UxState.stages().map((s, i) => `
        <div class="stage-card-mini">
          <div class="stage-card-mini__num">${i + 1}</div>
          <div class="stage-card-mini__body">
            <div class="stage-card-mini__title"><i data-lucide="${s.icon}" data-size="14"></i> ${s.label}</div>
            <div class="stage-card-mini__desc">${STAGE_DESC[s.id]}</div>
          </div>
        </div>`).join('');
      renderIcons(list);
    }

    const TROUBLES = [
      { q: 'My render failed at the asset gate', a: '<strong>Symptom:</strong> Render refuses at admission with “registered-ink validation failed”.<br><strong>Cause:</strong> An asset mask falls outside the source rectangle.<br><strong>Fix:</strong> Open the asset in the Asset Library, re-export the mask within the source viewBox, and re-upload. See <a href="asset-library.html" style="color: var(--primary)">Asset Library</a>.' },
      { q: 'TTS provider returned 503', a: '<strong>Symptom:</strong> Render fails at the voice anchor step with “503 after 3 retries”.<br><strong>Cause:</strong> The configured TTS provider is rate-limited or down.<br><strong>Fix:</strong> The fallback chain should kick in automatically. If not, open <a href="providers.html" style="color: var(--primary)">Providers</a> and verify the fallback is configured.' },
      { q: 'Image generation allowance exhausted', a: '<strong>Symptom:</strong> New image requests are refused.<br><strong>Cause:</strong> Monthly paid allowance is used up.<br><strong>Fix:</strong> Top up at <a href="usage-billing.html" style="color: var(--primary)">Usage &amp; Billing</a>, or wait for the cycle renewal.' },
      { q: 'Preview does not match the final render', a: '<strong>Symptom:</strong> The preview looks fine but the final render drifts.<br><strong>Cause:</strong> The preview and export may be running different resolved production configurations.<br><strong>Fix:</strong> The parity harness rejects claims when configs differ. Open the project overview and verify the production-config inspector shows no blocking diagnostics.' },
      { q: 'I cannot find my project', a: '<strong>Fix:</strong> Open <a href="production-library.html" style="color: var(--primary)">Projects</a> and toggle the “Archived” filter. Archived projects are hidden by default.' },
      { q: 'My notification badge will not clear', a: '<strong>Fix:</strong> Open <a href="activity-center.html" style="color: var(--primary)">Activity</a> and click “Mark all read”.' },
      { q: 'Which production type should I pick?', a: '<strong>Fix:</strong> The <a href="../create-production.html" style="color: var(--primary)">Create page</a> lists all eight production types with a “best for” line. Production types and content purposes are different things — “tutorial”, “explainer” or “kinetic typography” are content purposes that ride on top of a production lane, never a lane itself.' },
      { q: 'Why does every lane look different after Create?', a: '<strong>Because each lane has its own workflow.</strong> Whiteboard runs a seven-stage pipeline (brief → script → storyboard → drawing → voice → review → render). The other seven lanes open a lane-specific entry state; their full specialized editors arrive in a later milestone. The Whiteboard pipeline is never imposed on another lane.' }
    ];
    function renderTroubles() {
      const list = document.getElementById('trouble-list');
      if (!list) return;
      list.innerHTML = TROUBLES.map((t, i) => `
        <div class="trouble-item" data-idx="${i}">
          <div class="trouble-item__head" role="button" tabindex="0" aria-expanded="false">
            <span>${t.q}</span>
            <i data-lucide="chevron-down" data-size="16"></i>
          </div>
          <div class="trouble-item__body">${t.a}</div>
        </div>`).join('');
      list.querySelectorAll('.trouble-item').forEach(item => {
        const head = item.querySelector('.trouble-item__head');
        const toggle = () => {
          const open = item.classList.toggle('is-open');
          head.setAttribute('aria-expanded', String(open));
        };
        head.addEventListener('click', toggle);
        head.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
      });
      renderIcons(list);
    }

    function updateOnboardStatus() {
      const s = UxState.onboardingState();
      const el = document.getElementById('onboard-status');
      if (el) el.textContent = `${s.completedSteps.length} of 6 steps complete${s.dismissed ? ' · dismissed' : ''}`;
    }

    function renderOnboard() {
      const rail = document.getElementById('onboard-rail');
      if (rail && window.UxApp && typeof UxApp.renderOnboardingRail === 'function') UxApp.renderOnboardingRail('onboard-rail');
      updateOnboardStatus();
    }

    const resumeBtn = document.getElementById('resume-onboarding');
    if (resumeBtn) resumeBtn.addEventListener('click', () => {
      UxState.resumeOnboarding();
      App.toast('Onboarding resumed', 'success');
      renderOnboard();
    });
    const dismissBtn = document.getElementById('dismiss-onboarding');
    if (dismissBtn) dismissBtn.addEventListener('click', () => {
      UxState.dismissOnboarding();
      App.toast('Onboarding dismissed', 'neutral');
      renderOnboard();
    });
    document.addEventListener('ibismuh:onboarding-resumed', renderOnboard);
    document.addEventListener('ibismuh:onboarding-dismissed', renderOnboard);

    // Search filter
    const searchInput = document.getElementById('help-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        const q = searchInput.value.trim().toLowerCase();
        const root = document.getElementById('help-content');
        if (!q) {
          root.querySelectorAll('[data-searchable]').forEach(el => { el.style.display = ''; });
          return;
        }
        root.querySelectorAll('[data-searchable]').forEach(el => {
          const text = el.textContent.toLowerCase();
          el.style.display = text.includes(q) ? '' : 'none';
        });
      });
      // tag searchable blocks
      document.querySelectorAll('.help-card, .format-card-mini, .stage-card-mini, .trouble-item').forEach(el => el.setAttribute('data-searchable', ''));
    }

    renderLanes();
    renderStages();
    renderTroubles();
    renderOnboard();

// Export functions called via HTML onclick attributes (satisfies no-unused-vars)
globalThis.renderLanes = renderLanes;
globalThis.renderStages = renderStages;
globalThis.renderTroubles = renderTroubles;
