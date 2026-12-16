/* Dashboard-specific behavior */

document.addEventListener('DOMContentLoaded', () => {
  // Filter segmented control
  document.querySelectorAll('.project-grid').forEach(grid => {
    const segmented = grid.closest('.page__section').querySelector('.segmented');
    if (!segmented) return;
    segmented.querySelectorAll('.segmented__btn').forEach(btn => {
      btn.addEventListener('click', () => {
        segmented.querySelectorAll('.segmented__btn').forEach(b => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        App.toast(`Filtered by ${btn.textContent.trim()}`, 'neutral');
      });
    });
  });

  // Project cards — show hover affordance
  document.querySelectorAll('.project-card, .continue-card').forEach(card => {
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        card.click();
      }
    });
  });

  // Retry failed render
  document.querySelectorAll('.render-item--failed .btn--secondary').forEach(btn => {
    if (btn.textContent.includes('Retry')) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const item = btn.closest('.render-item');
        const badge = item.querySelector('.badge');
        const dot = item.querySelector('.status-dot');
        badge.className = 'badge badge--success';
        badge.textContent = 'Queued';
        dot.className = 'status-dot status-dot--success';
        App.toast('Render job re-queued', 'success');
      });
    }
  });
});
