/* Page-specific behavior for ux-02-settings */
const SECTIONS = {
      profile: {
        title: 'Profile', icon: 'user',
        desc: 'Identity shown across the studio. Editing the email triggers a mock validation; no real confirmation email is sent.',
        render: (s) => `
          <div class="form-grid">
            <div class="field"><label class="label" for="p-name">Display name</label><input class="input" id="p-name" data-bind="profile.displayName" value="${s.profile.displayName}"></div>
            <div class="field"><label class="label" for="p-handle">Handle</label><input class="input" id="p-handle" data-bind="profile.handle" value="${s.profile.handle}"></div>
            <div class="field field--full"><label class="label" for="p-email">Email <span class="label__hint">(validation enforced)</span></label><input class="input" id="p-email" type="email" data-bind="profile.email" value="${s.profile.email}"><div class="validation-error" id="p-email-err">Enter a valid email address.</div></div>
            <div class="field"><label class="label" for="p-role">Role</label><select class="select" id="p-role" data-bind="profile.role"><option ${s.profile.role==='Owner'?'selected':''}>Owner</option><option ${s.profile.role==='Editor'?'selected':''}>Editor</option><option ${s.profile.role==='Reviewer'?'selected':''}>Reviewer</option><option ${s.profile.role==='Viewer'?'selected':''}>Viewer</option></select></div>
            <div class="field"><label class="label" for="p-tz">Timezone</label><select class="select" id="p-tz" data-bind="profile.timezone"><option ${s.profile.timezone==='Africa/Lagos'?'selected':''}>Africa/Lagos</option><option ${s.profile.timezone==='Europe/London'?'selected':''}>Europe/London</option><option ${s.profile.timezone==='America/New_York'?'selected':''}>America/New_York</option><option ${s.profile.timezone==='Asia/Shanghai'?'selected':''}>Asia/Shanghai</option></select></div>
            <div class="field field--full"><label class="label" for="p-locale">Locale</label><select class="select" id="p-locale" data-bind="profile.locale"><option ${s.profile.locale==='en-NG'?'selected':''} value="en-NG">English (Nigeria)</option><option ${s.profile.locale==='en-US'?'selected':''} value="en-US">English (United States)</option><option ${s.profile.locale==='en-GB'?'selected':''} value="en-GB">English (United Kingdom)</option></select></div>
          </div>`
      },
      workspace: {
        title: 'Workspace preferences', icon: 'layout-dashboard',
        desc: 'Where the studio opens, how destructive actions are confirmed, and how long drafts are kept.',
        render: (s) => `
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Default landing page</div><div class="setting-row__desc">Where you land after signing in.</div></div><div class="setting-row__control"><select class="select" data-bind="workspace.defaultLanding"><option ${s.workspace.defaultLanding==='dashboard'?'selected':''} value="dashboard">Dashboard</option><option ${s.workspace.defaultLanding==='projects'?'selected':''} value="projects">Projects</option><option ${s.workspace.defaultLanding==='create'?'selected':''} value="create">Create</option></select></div></div>
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Confirm destructive actions</div><div class="setting-row__desc">Show a modal before delete / cancel / overwrite.</div></div><div class="setting-row__control"><label class="switch"><input type="checkbox" data-bind="workspace.confirmDestructive" ${s.workspace.confirmDestructive?'checked':''}><span class="switch__track"><span class="switch__thumb"></span></span></label></div></div>
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Auto-save drafts</div><div class="setting-row__desc">Persist unsaved studio state every 30s.</div></div><div class="setting-row__control"><label class="switch"><input type="checkbox" data-bind="workspace.autoSaveDrafts" ${s.workspace.autoSaveDrafts?'checked':''}><span class="switch__track"><span class="switch__thumb"></span></span></label></div></div>
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Draft retention</div><div class="setting-row__desc">Days before unsaved drafts are purged.</div></div><div class="setting-row__control"><input class="input" type="number" min="1" max="90" data-bind="workspace.draftRetentionDays" value="${s.workspace.draftRetentionDays}" style="width: 80px"></div></div>`
      },
      appearance: {
        title: 'Appearance', icon: 'palette',
        desc: 'Theme, density, motion and font choices. Theme switching is live — try it.',
        render: (s) => `
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Theme</div><div class="setting-row__desc">Dark (default) or light. Both pass WCAG 2.2 AA on the studio palette.</div></div>
            <div class="setting-row__control"><div class="segmented" role="group" aria-label="Theme">
              <button class="segmented__btn ${s.appearance.theme==='dark'?'is-active':''}" data-theme-pick="dark">Dark</button>
              <button class="segmented__btn ${s.appearance.theme==='light'?'is-active':''}" data-theme-pick="light">Light</button>
            </div></div>
          </div>
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Density</div><div class="setting-row__desc">Comfortable adds breathing room; compact fits more on screen.</div></div>
            <div class="setting-row__control"><div class="segmented"><button class="segmented__btn ${s.appearance.density==='comfortable'?'is-active':''}" data-bind-pick="appearance.density" data-pick="comfortable">Comfortable</button><button class="segmented__btn ${s.appearance.density==='compact'?'is-active':''}" data-bind-pick="appearance.density" data-pick="compact">Compact</button></div></div>
          </div>
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Reduce motion</div><div class="setting-row__desc">Override the system setting and disable animations.</div></div><div class="setting-row__control"><label class="switch"><input type="checkbox" data-bind="appearance.reduceMotion" ${s.appearance.reduceMotion?'checked':''}><span class="switch__track"><span class="switch__thumb"></span></span></label></div></div>
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Mono font for labels</div><div class="setting-row__desc">Use JetBrains Mono for timecodes and revision labels everywhere.</div></div><div class="setting-row__control"><label class="switch"><input type="checkbox" data-bind="appearance.monoFont" ${s.appearance.monoFont?'checked':''}><span class="switch__track"><span class="switch__thumb"></span></span></label></div></div>`
      },
      video: {
        title: 'Default video settings', icon: 'video',
        desc: 'Applied to every new production unless overridden in the brief.',
        render: (s) => `
          <div class="form-grid">
            <div class="field"><label class="label" for="v-res">Default resolution</label><select class="select" data-bind="video.defaultResolution" id="v-res"><option ${s.video.defaultResolution==='1280×720'?'selected':''}>1280×720</option><option ${s.video.defaultResolution==='1920×1080'?'selected':''}>1920×1080</option><option ${s.video.defaultResolution==='2560×1440'?'selected':''}>2560×1440</option><option ${s.video.defaultResolution==='3840×2160'?'selected':''}>3840×2160</option></select></div>
            <div class="field"><label class="label" for="v-asp">Default aspect ratio</label><select class="select" data-bind="video.defaultAspect" id="v-asp"><option ${s.video.defaultAspect==='16:9'?'selected':''}>16:9</option><option ${s.video.defaultAspect==='9:16'?'selected':''}>9:16</option><option ${s.video.defaultAspect==='1:1'?'selected':''}>1:1</option><option ${s.video.defaultAspect==='4:3'?'selected':''}>4:3</option><option ${s.video.defaultAspect==='21:9'?'selected':''}>21:9</option></select></div>
            <div class="field"><label class="label" for="v-fps">Default FPS</label><select class="select" data-bind="video.defaultFps" id="v-fps"><option ${s.video.defaultFps==24?'selected':''}>24</option><option ${s.video.defaultFps==30?'selected':''}>30</option><option ${s.video.defaultFps==60?'selected':''}>60</option></select></div>
            <div class="field"><label class="label" for="v-fmt">Default output format</label><select class="select" data-bind="video.defaultFormat" id="v-fmt"><option ${s.video.defaultFormat==='mp4'?'selected':''}>mp4</option><option ${s.video.defaultFormat==='webm'?'selected':''}>webm</option><option ${s.video.defaultFormat==='mov'?'selected':''}>mov</option></select></div>
            <div class="field field--full"><label class="label" for="v-bd">Bit depth</label><select class="select" data-bind="video.bitDepth" id="v-bd"><option ${s.video.bitDepth==8?'selected':''}>8</option><option ${s.video.bitDepth==10?'selected':''}>10</option></select></div>
          </div>`
      },
      language: {
        title: 'Language', icon: 'globe',
        desc: 'Interface, narration, and caption language are independent.',
        render: (s) => `
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Interface language</div><div class="setting-row__desc">Studio UI strings.</div></div><div class="setting-row__control"><select class="select" data-bind="language.ui"><option ${s.language.ui==='en'?'selected':''} value="en">English</option><option ${s.language.ui==='fr'?'selected':''} value="fr">Français</option><option ${s.language.ui==='es'?'selected':''} value="es">Español</option><option ${s.language.ui==='yo'?'selected':''} value="yo">Yorùbá</option><option ${s.language.ui==='ha'?'selected':''} value="ha">Hausa</option><option ${s.language.ui==='ig'?'selected':''} value="ig">Igbo</option></select></div></div>
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Narration language</div><div class="setting-row__desc">Default voice language for new productions.</div></div><div class="setting-row__control"><select class="select" data-bind="language.narration"><option ${s.language.narration==='en'?'selected':''} value="en">English</option><option ${s.language.narration==='fr'?'selected':''} value="fr">Français</option><option ${s.language.narration==='es'?'selected':''} value="es">Español</option></select></div></div>
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Caption language</div><div class="setting-row__desc">Auto-caption language for the burned-in track.</div></div><div class="setting-row__control"><select class="select" data-bind="language.caption"><option ${s.language.caption==='en'?'selected':''} value="en">English</option><option ${s.language.caption==='fr'?'selected':''} value="fr">Français</option><option ${s.language.caption==='es'?'selected':''} value="es">Español</option></select></div></div>`
      },
      accessibility: {
        title: 'Accessibility', icon: 'eye',
        desc: 'Display and assistive adjustments. Honours the 12px typography floor — text scaling tops out at 1.2×.',
        render: (s) => `
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Text scale</div><div class="setting-row__desc">Multiplies the base font size. Floor stays at 12px.</div></div><div class="setting-row__control"><div class="range-row"><input type="range" min="1" max="1.2" step="0.1" data-bind="accessibility.textSize" value="${s.accessibility.textSize}"><span class="mono" id="ts-label">${s.accessibility.textSize}×</span></div></div></div>
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">High contrast</div><div class="setting-row__desc">Strengthens borders and lifts secondary text to primary.</div></div><div class="setting-row__control"><label class="switch"><input type="checkbox" data-bind="accessibility.highContrast" ${s.accessibility.highContrast?'checked':''}><span class="switch__track"><span class="switch__thumb"></span></span></label></div></div>
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Screen-reader hints</div><div class="setting-row__desc">Adds aria-label to interactive elements that rely on icons alone.</div></div><div class="setting-row__control"><label class="switch"><input type="checkbox" data-bind="accessibility.screenReaderHints" ${s.accessibility.screenReaderHints?'checked':''}><span class="switch__track"><span class="switch__thumb"></span></span></label></div></div>
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Caption overlay</div><div class="setting-row__desc">Render visible captions on previews by default.</div></div><div class="setting-row__control"><label class="switch"><input type="checkbox" data-bind="accessibility.captionOverlay" ${s.accessibility.captionOverlay?'checked':''}><span class="switch__track"><span class="switch__thumb"></span></span></label></div></div>`
      },
      notifications: {
        title: 'Notification preferences', icon: 'bell',
        desc: 'How and when the studio pings you.',
        render: (s) => `
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Email notifications</div><div class="setting-row__desc">Send a digest to your registered email.</div></div><div class="setting-row__control"><label class="switch"><input type="checkbox" data-bind="notifications.email" ${s.notifications.email?'checked':''}><span class="switch__track"><span class="switch__thumb"></span></span></label></div></div>
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">In-app notifications</div><div class="setting-row__desc">Show the activity bell badge in the header.</div></div><div class="setting-row__control"><label class="switch"><input type="checkbox" data-bind="notifications.inApp" ${s.notifications.inApp?'checked':''}><span class="switch__track"><span class="switch__thumb"></span></span></label></div></div>
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Digest frequency</div><div class="setting-row__desc">When the email digest is sent.</div></div><div class="setting-row__control"><select class="select" data-bind="notifications.digest"><option ${s.notifications.digest==='daily'?'selected':''} value="daily">Daily</option><option ${s.notifications.digest==='weekly'?'selected':''} value="weekly">Weekly</option><option ${s.notifications.digest==='never'?'selected':''} value="never">Never</option></select></div></div>
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Mute during render</div><div class="setting-row__desc">Suppress non-urgent notifications while a render is in flight.</div></div><div class="setting-row__control"><label class="switch"><input type="checkbox" data-bind="notifications.muteDuringRender" ${s.notifications.muteDuringRender?'checked':''}><span class="switch__track"><span class="switch__thumb"></span></span></label></div></div>
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Approval requests</div><div class="setting-row__desc">When to ping for approvals.</div></div><div class="setting-row__control"><select class="select" data-bind="notifications.approvals"><option ${s.notifications.approvals==='immediate'?'selected':''} value="immediate">Immediate</option><option ${s.notifications.approvals==='urgent'?'selected':''} value="urgent">Urgent only</option><option ${s.notifications.approvals==='digest'?'selected':''} value="digest">In digest</option></select></div></div>
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Render failures</div><div class="setting-row__desc">When to ping on render failure.</div></div><div class="setting-row__control"><select class="select" data-bind="notifications.renderFailures"><option ${s.notifications.renderFailures==='immediate'?'selected':''} value="immediate">Immediate</option><option ${s.notifications.renderFailures==='digest'?'selected':''} value="digest">In digest</option></select></div></div>`
      },
      storage: {
        title: 'Storage', icon: 'database',
        desc: 'Local cache and cloud backup of project artifacts.',
        render: (s) => `
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Cloud backup</div><div class="setting-row__desc">Mirror project artifacts to your cloud bucket.</div></div><div class="setting-row__control"><label class="switch"><input type="checkbox" data-bind="storage.cloudBackup" ${s.storage.cloudBackup?'checked':''}><span class="switch__track"><span class="switch__thumb"></span></span></label></div></div>
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Local cache</div><div class="setting-row__desc">Cache rendered frames locally for faster scrubbing.</div></div><div class="setting-row__control"><label class="switch"><input type="checkbox" data-bind="storage.localCache" ${s.storage.localCache?'checked':''}><span class="switch__track"><span class="switch__thumb"></span></span></label></div></div>
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Max local cache</div><div class="setting-row__desc">GB of disk the local cache may consume.</div></div><div class="setting-row__control"><input class="input" type="number" min="1" max="64" data-bind="storage.maxLocalGb" value="${s.storage.maxLocalGb}" style="width: 80px"> GB</div></div>`
      },
      security: {
        title: 'Security', icon: 'lock',
        desc: 'Authentication strength and session lifetime. No real credentials are stored or transmitted.',
        render: (s) => `
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Two-factor authentication</div><div class="setting-row__desc">Require a TOTP code at sign-in.</div></div><div class="setting-row__control"><label class="switch"><input type="checkbox" data-bind="security.twoFactor" ${s.security.twoFactor?'checked':''}><span class="switch__track"><span class="switch__thumb"></span></span></label></div></div>
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">Session timeout</div><div class="setting-row__desc">Minutes of inactivity before sign-out.</div></div><div class="setting-row__control"><input class="input" type="number" min="5" max="480" data-bind="security.sessionTimeoutMin" value="${s.security.sessionTimeoutMin}" style="width: 80px"> min</div></div>
          <div class="setting-row"><div class="setting-row__info"><div class="setting-row__title">API token rotation</div><div class="setting-row__desc">Days before API tokens must be rotated.</div></div><div class="setting-row__control"><input class="input" type="number" min="1" max="365" data-bind="security.apiTokenRotationDays" value="${s.security.apiTokenRotationDays}" style="width: 80px"> days</div></div>`
      }
    };

    let currentSection = 'profile';

    function renderSection(key) {
      currentSection = key;
      const s = UxState.settings();
      const def = SECTIONS[key];
      document.querySelectorAll('.settings-nav__item').forEach(el => el.classList.toggle('is-active', el.getAttribute('data-section') === key));
      const dirty = UxState.settingsDirty(key);
      const root = document.getElementById('settings-content');
      root.innerHTML = `
        <div class="settings-panel">
          <div class="settings-panel__head">
            <div>
              <div class="settings-panel__title"><i data-lucide="${def.icon}" data-size="18"></i> ${def.title}</div>
              <div class="settings-panel__desc">${def.desc}</div>
            </div>
            <div class="row row--gap-3">
              <span class="dirty-indicator ${dirty ? 'is-visible' : ''}" id="dirty-ind"><i data-lucide="circle" data-size="8"></i> Unsaved changes</span>
              <span class="saved-indicator" id="saved-ind"><i data-lucide="check" data-size="14"></i> Saved</span>
            </div>
          </div>
          <div class="settings-panel__body">${def.render(s)}</div>
          <div class="settings-panel__footer">
            <button class="btn btn--secondary" id="restore-section"><i data-lucide="undo" data-size="14"></i> Restore defaults</button>
            <div class="spacer"></div>
            <button class="btn btn--ghost" id="discard-section">Discard changes</button>
            <button class="btn btn--primary" id="save-section"><i data-lucide="save" data-size="14"></i> Save</button>
          </div>
        </div>`;
      renderIcons(root);
      wireInputs(root);
      // wire theme pick buttons (live)
      root.querySelectorAll('[data-theme-pick]').forEach(btn => {
        btn.addEventListener('click', () => {
          const t = btn.getAttribute('data-theme-pick');
          UxState.setTheme(t);
          root.querySelectorAll('[data-theme-pick]').forEach(b => b.classList.toggle('is-active', b === btn));
          // mark dirty for appearance
          markDirty();
        });
      });
      root.querySelectorAll('[data-bind-pick]').forEach(btn => {
        btn.addEventListener('click', () => {
          const path = btn.getAttribute('data-bind-pick');
          const val = btn.getAttribute('data-pick');
          const [g, k] = path.split('.');
          const patch = {}; patch[k] = val;
          UxState.updateSettings(g, patch);
          root.querySelectorAll(`[data-bind-pick="${path}"]`).forEach(b => b.classList.toggle('is-active', b === btn));
          markDirty();
        });
      });
      // text scale live apply
      const tsSlider = root.querySelector('input[type="range"][data-bind="accessibility.textSize"]');
      if (tsSlider) {
        tsSlider.addEventListener('input', () => {
          const v = parseFloat(tsSlider.value);
          document.getElementById('ts-label').textContent = v.toFixed(1) + '×';
          document.documentElement.setAttribute('data-text-scale', v === 1 ? '' : v.toFixed(1));
        });
      }
      // high-contrast live apply
      const hcToggle = root.querySelector('input[type="checkbox"][data-bind="accessibility.highContrast"]');
      if (hcToggle) {
        hcToggle.addEventListener('change', () => {
          document.documentElement.setAttribute('data-high-contrast', hcToggle.checked ? 'true' : 'false');
        });
      }
      // email validation
      const emailInput = root.querySelector('#p-email');
      if (emailInput) {
        emailInput.addEventListener('blur', () => {
          const valid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailInput.value);
          emailInput.classList.toggle('is-invalid', !valid);
          document.getElementById('p-email-err').classList.toggle('is-visible', !valid);
        });
      }
      // footer buttons
      document.getElementById('save-section').addEventListener('click', () => {
        commitSection(key);
        flashSaved();
        App.toast(`${def.title} preferences saved (mock)`, 'success');
      });
      document.getElementById('restore-section').addEventListener('click', () => {
        UxState.restoreDefaults(key);
        renderSection(key);
        App.toast(`${def.title} restored to defaults`, 'neutral');
        // also reset live overrides if we just restored appearance/accessibility
        if (key === 'appearance') { UxState.applyTheme(); document.documentElement.removeAttribute('data-text-scale'); document.documentElement.removeAttribute('data-high-contrast'); }
        if (key === 'accessibility') { const s2 = UxState.settings(); document.documentElement.setAttribute('data-text-scale', s2.accessibility.textSize === 1 ? '' : s2.accessibility.textSize.toFixed(1)); document.documentElement.setAttribute('data-high-contrast', s2.accessibility.highContrast ? 'true' : 'false'); }
      });
      document.getElementById('discard-section').addEventListener('click', () => {
        renderSection(key);
        App.toast('Changes discarded', 'neutral');
      });
      // apply live overrides for accessibility if section is accessibility
      if (key === 'accessibility') {
        document.documentElement.setAttribute('data-text-scale', s.accessibility.textSize === 1 ? '' : s.accessibility.textSize.toFixed(1));
        document.documentElement.setAttribute('data-high-contrast', s.accessibility.highContrast ? 'true' : 'false');
      }
    }

    function wireInputs(root) {
      root.querySelectorAll('[data-bind]').forEach(el => {
        const path = el.getAttribute('data-bind');
        const evt = (el.type === 'checkbox' || el.tagName === 'SELECT') ? 'change' : 'input';
        el.addEventListener(evt, markDirty);
      });
    }

    function markDirty() {
      const ind = document.getElementById('dirty-ind');
      if (ind) ind.classList.add('is-visible');
      const saved = document.getElementById('saved-ind');
      if (saved) saved.classList.remove('is-visible');
    }

    function flashSaved() {
      const ind = document.getElementById('dirty-ind');
      const saved = document.getElementById('saved-ind');
      if (ind) ind.classList.remove('is-visible');
      if (saved) { saved.classList.add('is-visible'); setTimeout(() => saved.classList.remove('is-visible'), 2200); }
    }

    function commitSection(key) {
      const root = document.getElementById('settings-content');
      const patch = {};
      root.querySelectorAll(`[data-bind]`).forEach(el => {
        const path = el.getAttribute('data-bind');
        const [g, k] = path.split('.');
        if (g !== key) return;
        let v;
        if (el.type === 'checkbox') v = el.checked;
        else if (el.type === 'number' || el.type === 'range') v = el.type === 'number' ? parseInt(el.value, 10) : parseFloat(el.value);
        else v = el.value;
        if (!patch[g]) patch[g] = {};
        patch[g][k] = v;
      });
      Object.keys(patch).forEach(g => UxState.updateSettings(g, patch[g]));
      // for appearance.theme, also call setTheme so it applies + persists in theme key
      if (patch.appearance && patch.appearance.theme) UxState.setTheme(patch.appearance.theme);
    }

    // nav wiring
    document.querySelectorAll('.settings-nav__item').forEach(el => {
      el.addEventListener('click', (e) => { e.preventDefault(); renderSection(el.getAttribute('data-section')); });
    });

    // restore all defaults
    document.getElementById('restore-all').addEventListener('click', () => {
      UxState.restoreDefaults();
      UxState.setTheme('dark');
      document.documentElement.removeAttribute('data-text-scale');
      document.documentElement.removeAttribute('data-high-contrast');
      renderSection(currentSection);
      App.toast('All settings restored to defaults', 'neutral');
    });

    renderSection('profile');
