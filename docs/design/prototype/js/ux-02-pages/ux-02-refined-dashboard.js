/* Page-specific behavior for ux-02-refined-dashboard */
// === Segmented filter for recent activity ===
    const seg = document.getElementById('filterSegmented');
    if (seg) {
      seg.addEventListener('click', (e) => {
        const btn = e.target.closest('.segmented__btn');
        if (!btn) return;
        seg.querySelectorAll('.segmented__btn').forEach(b => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        const filter = btn.dataset.filter;
        const cards = document.querySelectorAll('#projectGrid .project-card');
        let visible = 0;
        cards.forEach(card => {
          const type = card.dataset.type;
          const match = (filter === 'all')
            || (filter === 'whiteboard' && type === 'whiteboard')
            || (filter === 'cinematic' && type === 'cinematic')
            || (filter === 'graphics' && (type === 'graphics' || type === 'explainer' || type === 'tutorial'));
          card.style.display = match ? '' : 'none';
          if (match) visible++;
        });
        App.toast(`Showing ${visible} of ${cards.length} projects`, 'neutral');
      });
    }

    // === Retry failed render ===
    function retryRender(btn) {
      const item = btn.closest('.render-item');
      btn.disabled = true;
      btn.innerHTML = '<i data-lucide="loader" data-size="12"></i> Retrying…';
      renderIcons(btn);
      setTimeout(() => {
        item.classList.remove('render-item--failed');
        item.style.cursor = 'pointer';
        const head = item.querySelector('.render-item__head');
        head.querySelector('.status-dot').classList.remove('status-dot--error');
        head.querySelector('.badge').classList.remove('badge--error');
        head.querySelector('.badge').classList.add('badge--success');
        head.querySelector('.badge').textContent = 'Running';
        item.querySelector('.render-item__meta').innerHTML = '<span class="mono text-xs text-secondary">720p · 24fps</span><span class="mono text-xs text-secondary">~2 min left</span>';
        const btns = item.querySelector('.row');
        if (btns) btns.remove();
        const prog = document.createElement('div');
        prog.className = 'progress';
        prog.innerHTML = '<div class="progress__fill progress__fill--success" style="width:8%"></div>';
        item.appendChild(prog);
        App.toast('Render requeued — restarting at frame 312', 'success');
        renderIcons(item);
        // Animate progress
        let p = 8;
        const fill = prog.querySelector('.progress__fill');
        const t = setInterval(() => {
          p = Math.min(100, p + Math.random() * 10);
          fill.style.width = p + '%';
          if (p >= 100) clearInterval(t);
        }, 800);
      }, 1100);
    }

    // === Header search → command palette mock ===
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && searchInput.value.trim()) {
          App.toast(`Searching for "${searchInput.value.trim()}"…`, 'neutral');
        }
      });
    }

    // Export function called via HTML onclick handler
    globalThis.retryRender = retryRender;
