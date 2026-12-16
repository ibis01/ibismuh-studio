/* Page-specific behavior for ux-02-project-overview */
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

    // === Approve storyboard revision ===
    function approveRevision() {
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
      // Update the next-action card
      const na = document.querySelector('.next-action');
      if (na) {
        na.innerHTML = `
          <div class="next-action__label">Next</div>
          <div class="next-action__title">Continue drawing Scene 3 — Charge controller</div>
          <div class="next-action__desc">Scene 2 storyboard is approved. Open the drawing studio to continue Scene 3 illustrations.</div>
          <div class="row row--gap-2" style="margin-top:6px">
            <button class="btn btn--primary btn--sm" onclick="App.navigate('../drawing-studio.html')"><i data-lucide="play" data-size="12"></i> Resume drawing</button>
          </div>`;
        renderIcons(na);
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

    // === Scene pill click → navigate to studio ===
    document.addEventListener('click', e => {
      const pill = e.target.closest('.scene-pill');
      if (!pill) return;
      e.stopPropagation();
      const card = pill.closest('.stage-card');
      if (!card) return;
      // Prevent the card's own onclick by stopping propagation already done
      App.navigate('../drawing-studio.html');
    });

    // Export functions called via HTML onclick handlers
    // (explicit module interface — targeted, not indiscriminate)
    globalThis.openStageModal = openStageModal;
    globalThis.approveRevision = approveRevision;
    globalThis.retryFailedRender = retryFailedRender;
