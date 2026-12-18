// MediTrack Care – Settings (4 Themes, 8 Languages, Phone Preview, Meal Alarm Times, Ringtone & Volume, Password)

import { apiRequest } from './api.js';
import {
  applyLanguage,
  applyTheme,
  applyViewMode,
  escapeHtml,
  getState,
  initAppShell,
  refreshShell,
  renderIcons,
  showToast
} from './app.js';
import { getBrowserNotificationStatus, playAlarmRingtone, requestBrowserNotificationPermission } from './notifications.js';
import { getVoiceSelectionInfo, speakSingleVoiceAlert, stopVoiceOverSpeech } from './alarm-engine.js';
import { readTime12PickerById, renderTime12PickerHtml } from './time-utils.js';
import { buildVoiceOverScript, LANGUAGES, t } from './translations.js';

const THEMES = [
  {
    id: 'soft-lavender',
    name: 'Soft Lavender Care',
    badge: 'Default',
    desc: 'Off-white lavender canvas, pure white cards & violet accents.',
    color: '#7C3AED'
  },
  {
    id: 'modern-clinical',
    name: 'Modern Clinical Blue',
    badge: 'Theme 2',
    desc: 'Navy sidebar, sky-blue accents & crisp clinical borders.',
    color: '#0F2544'
  },
  {
    id: 'mint-healthcare',
    name: 'Mint Healthcare',
    badge: 'Theme 3',
    desc: 'Fresh mint gradients, teal highlights & calm rounded cards.',
    color: '#10B981'
  },
  {
    id: 'dark-premium',
    name: 'Dark Premium Medical',
    badge: 'Theme 4',
    desc: 'Dark navy surfaces, Space Grotesk headings & cyan glow.',
    color: '#0B1324'
  }
];

function splitLangLabels(fullLabel) {
  const match = fullLabel.match(/^(.+?)\s*\((.+?)\)$/);
  if (match) return { native: match[1].trim(), english: match[2].trim() };
  return { native: fullLabel, english: fullLabel };
}

async function renderSettingsPage() {
  const container = document.getElementById('pageContent');
  const { lang, preferences, user } = getState();

  try {
    const data = await apiRequest('/api/settings', { includePatientQuery: false });
    const s = data.settings;
    const acc = data.account;
    const notifPerm = getBrowserNotificationStatus();
    const mealTimes = s.mealTimes || { breakfast: '08:00', lunch: '13:00', snacks: '17:00', dinner: '20:00' };
    const avatarUrl = acc.avatarUrl || user?.avatarUrl || '';
    const initials = (acc.fullName || user?.fullName || 'MT')
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('');

    container.innerHTML = `
      <!-- Header Banner -->
      <section class="welcome-banner">
        <div>
          <h1>${t('navSettings', lang)}</h1>
          <p class="welcome-subtitle">Customize visual theme, Indian language, phone preview mode, meal alarm times, and audio alerts.</p>
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          <button type="button" class="btn ${s.viewMode === 'desktop' ? 'btn-primary' : 'btn-secondary'}" data-pick-view="desktop">
            <i data-lucide="monitor" style="width:15px;height:15px;"></i> Desktop
          </button>
          <button type="button" class="btn ${s.viewMode === 'phone' ? 'btn-primary' : 'btn-secondary'}" data-pick-view="phone">
            <i data-lucide="smartphone" style="width:15px;height:15px;"></i> Phone (390px)
          </button>
        </div>
      </section>

      <!-- Profile Photo Upload -->
      <section class="card">
        <div class="card-header">
          <h3 class="card-title">
            <span class="section-icon-badge" style="background:var(--bg-badge);color:var(--primary);"><i data-lucide="camera"></i></span>
            <span>Profile Photo</span>
          </h3>
          <span class="badge ${avatarUrl ? 'badge-taken' : 'badge-warning'}">
            ${avatarUrl ? '✓ Photo Uploaded' : 'No Photo Uploaded'}
          </span>
        </div>
        <div class="inner-row-card" style="flex-wrap:wrap;gap:14px;">
          <div style="display:flex;align-items:center;gap:14px;">
            <div class="avatar-circle" style="width:62px;height:62px;font-size:1.2rem;flex-shrink:0;">
              ${
                avatarUrl
                  ? `<img src="${escapeHtml(avatarUrl)}" alt="${escapeHtml(acc.fullName || 'User')}" class="avatar-photo-img" />`
                  : escapeHtml(initials)
              }
            </div>
            <div>
              <div style="font-weight:700;font-size:0.98rem;">${escapeHtml(acc.fullName || user?.fullName || '')}</div>
              <div class="muted-text" style="font-size:0.82rem;">${escapeHtml(acc.email)} • ${escapeHtml((user?.role || acc.role || 'patient').toUpperCase())}</div>
              <div class="muted-text" style="font-size:0.76rem;margin-top:2px;">Shown in sidebar, top header, and authorized caregiver views (all common image formats up to 5 MB).</div>
            </div>
          </div>
          <label class="btn btn-primary" style="cursor:pointer;">
            <i data-lucide="upload" style="width:15px;height:15px;"></i>
            <span>${avatarUrl ? 'Change Profile Photo' : 'Upload Profile Photo'}</span>
            <input type="file" id="settingsAvatarInput" accept="image/*,.heic,.heif,.avif,.tiff,.tif,.bmp,.gif,.webp,.png,.jpg,.jpeg" class="hidden" />
          </label>
        </div>
      </section>

      <!-- Visual Design Themes (4-Column Horizontal Grid) -->
      <section class="card">
        <div class="card-header">
          <h3 class="card-title">
            <span class="section-icon-badge" style="background:var(--bg-badge);color:var(--primary);"><i data-lucide="palette"></i></span>
            <span>Visual Design Themes</span>
          </h3>
        </div>
        <div class="grid-4">
          ${THEMES.map(
            (th) => `
            <button type="button" class="inner-row-card" data-pick-theme="${th.id}"
              style="flex-direction:column;align-items:flex-start;text-align:left;cursor:pointer;border:${
                s.theme === th.id ? '2px solid var(--primary)' : '1px solid var(--border-color)'
              };background:${s.theme === th.id ? 'var(--bg-surface-soft)' : 'var(--bg-surface)'};">
              <div style="width:100%;display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                <span style="width:22px;height:22px;border-radius:7px;background:${th.color};display:inline-block;"></span>
                <span class="badge ${s.theme === th.id ? 'badge-neutral' : 'badge-taken'}">${escapeHtml(th.badge)}</span>
              </div>
              <div style="font-weight:700;font-size:0.92rem;">${escapeHtml(th.name)}</div>
              <div class="muted-text" style="font-size:0.78rem;">${escapeHtml(th.desc)}</div>
            </button>`
          ).join('')}
        </div>
      </section>

      <!-- Indian Language Selection (4x2 Grid) -->
      <section class="card">
        <div class="card-header">
          <h3 class="card-title">
            <span class="section-icon-badge" style="background:var(--bg-badge);color:var(--primary);"><i data-lucide="languages"></i></span>
            <span>Indian Language Selection</span>
          </h3>
          <span class="badge badge-taken">8 Languages Supported</span>
        </div>
        <div class="grid-4">
          ${LANGUAGES.map((l) => {
            const parts = splitLangLabels(l.label);
            const active = s.language === l.code;
            return `
              <button type="button" class="inner-row-card" data-pick-lang="${l.code}"
                style="flex-direction:column;align-items:flex-start;text-align:left;cursor:pointer;border:${
                  active ? '2px solid var(--primary)' : '1px solid var(--border-color)'
                };background:${active ? 'var(--bg-surface-soft)' : 'var(--bg-surface)'};">
                <div style="width:100%;display:flex;justify-content:space-between;align-items:center;">
                  <strong style="font-size:0.96rem;">${escapeHtml(parts.native)}</strong>
                  ${active ? `<span class="badge badge-taken">Active</span>` : ''}
                </div>
                <div class="muted-text" style="font-size:0.78rem;">${escapeHtml(parts.english)}</div>
              </button>`;
          }).join('')}
        </div>
      </section>

      <!-- Meal Reminder Time Pickers (12h AM/PM for Food Alarms) -->
      <section class="card card-blush">
        <div class="card-header">
          <h3 class="card-title">
            <span class="section-icon-badge" style="background:var(--bg-surface);color:var(--accent);"><i data-lucide="utensils"></i></span>
            <span>Meal Reminder Time Pickers (12h AM/PM IST)</span>
          </h3>
          <span class="muted-text">Triggers "Did you take your food?" prompt automatically</span>
        </div>
        <form id="mealTimesForm" class="grid-2" style="align-items:end;">
          <div class="form-group">
            <label class="form-label">Breakfast (AM/PM)</label>
            ${renderTime12PickerHtml({ idPrefix: 'mealTimeBreakfast', value: mealTimes.breakfast, allowEmpty: false, defaultAmPm: 'AM' })}
          </div>
          <div class="form-group">
            <label class="form-label">Lunch (AM/PM)</label>
            ${renderTime12PickerHtml({ idPrefix: 'mealTimeLunch', value: mealTimes.lunch, allowEmpty: false, defaultAmPm: 'PM' })}
          </div>
          <div class="form-group">
            <label class="form-label">Snacks (AM/PM)</label>
            ${renderTime12PickerHtml({ idPrefix: 'mealTimeSnacks', value: mealTimes.snacks, allowEmpty: false, defaultAmPm: 'PM' })}
          </div>
          <div class="form-group">
            <label class="form-label">Dinner (AM/PM)</label>
            ${renderTime12PickerHtml({ idPrefix: 'mealTimeDinner', value: mealTimes.dinner, allowEmpty: false, defaultAmPm: 'PM' })}
          </div>
          <div class="form-group full-width" style="display:flex;justify-content:flex-end;">
            <button type="submit" class="btn btn-primary">Save Meal Alarm Times</button>
          </div>
        </form>
      </section>

      <!-- Notification, Ringtone & Volume Preferences -->
      <section class="card">
        <div class="card-header">
          <h3 class="card-title">
            <span class="section-icon-badge" style="background:var(--bg-badge);color:var(--primary);"><i data-lucide="bell-ring"></i></span>
            <span>Notifications, Ringtone &amp; Alarm Volume</span>
          </h3>
        </div>
        <form id="settingsForm" class="grid-2">
          <div class="inner-row-card">
            <div>
              <div style="font-weight:700;font-size:0.88rem;">Browser Notifications</div>
              <div class="muted-text" style="font-size:0.78rem;">Status: ${escapeHtml(notifPerm)}</div>
            </div>
            <button type="button" class="btn btn-pill btn-secondary" id="reqNotifPermBtn">Request</button>
          </div>
          <div class="inner-row-card">
            <div>
              <div style="font-weight:700;font-size:0.88rem;">1-Minute Multilingual Voice-Over</div>
              <div class="muted-text" style="font-size:0.78rem;">Speak patient name, time &amp; medicine 3x + vibrate mobile device</div>
            </div>
            <div style="display:flex;align-items:center;gap:10px;">
              <button type="button" class="btn btn-sm btn-soft" id="testVoiceOverBtn">🔊 Test Voice</button>
              <label class="toggle-switch">
                <input type="checkbox" id="setVoiceOverEnabled" ${s.voiceOverEnabled !== false ? 'checked' : ''} />
                <span class="toggle-slider"></span>
              </label>
            </div>
          </div>
          <div class="inner-row-card">
            <div>
              <div style="font-weight:700;font-size:0.88rem;">${t('soundAlerts', lang)}</div>
              <div class="muted-text" style="font-size:0.78rem;">Play ringtone for medication &amp; meal alarms</div>
            </div>
            <label class="toggle-switch">
              <input type="checkbox" id="setSoundEnabled" ${s.soundAlertsEnabled ? 'checked' : ''} />
              <span class="toggle-slider"></span>
            </label>
          </div>
          <div class="form-group">
            <label class="form-label" for="setSoundTone">Alarm Ringtone</label>
            <select id="setSoundTone" class="form-control">
              <option value="gentle_chime" ${s.soundTone === 'gentle_chime' ? 'selected' : ''}>Gentle Lavender Chime</option>
              <option value="soft_bell" ${s.soundTone === 'soft_bell' ? 'selected' : ''}>Soft Clinical Bell</option>
              <option value="calm_pulse" ${s.soundTone === 'calm_pulse' ? 'selected' : ''}>Calm Pulse</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="setAlarmVolume">Alarm Volume (<span id="alarmVolLabel">${s.alarmVolume ?? 80}</span>%)</label>
            <div style="display:flex;gap:10px;align-items:center;">
              <input type="range" id="setAlarmVolume" min="10" max="100" step="5" value="${s.alarmVolume ?? 80}" style="flex:1;accent-color:var(--primary);" />
              <button type="button" class="btn btn-sm btn-secondary" id="testVolumeToneBtn">Test</button>
            </div>
          </div>
        </form>
      </section>

      <!-- Account & Password Management -->
      <section class="card">
        <div class="card-header">
          <h3 class="card-title">
            <span class="section-icon-badge" style="background:var(--bg-badge);color:var(--primary);"><i data-lucide="lock"></i></span>
            <span>Account &amp; Password Management</span>
          </h3>
        </div>
        <form id="changePasswordForm" class="grid-3" style="align-items:end;">
          <div class="form-group">
            <label class="form-label">Account Email</label>
            <input class="form-control" value="${escapeHtml(acc.email)}" readonly />
          </div>
          <div class="form-group">
            <label class="form-label" for="curPass">Current Password</label>
            <input type="password" id="curPass" class="form-control" required placeholder="Current password" />
          </div>
          <div class="form-group">
            <label class="form-label" for="newPass">New Password (min 8 chars)</label>
            <input type="password" id="newPass" class="form-control" required minlength="8" placeholder="New password" />
          </div>
          <div class="form-group full-width" style="display:flex;align-items:flex-end;">
            <button type="submit" class="btn btn-primary">Update Password</button>
          </div>
        </form>
      </section>
    `;

    renderIcons();

    container.querySelector('#settingsAvatarInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) {
        showToast('Profile image must be 5 MB or smaller.', 'error');
        e.target.value = '';
        return;
      }
      if (file.size === 0) {
        showToast('Selected image file is empty or corrupted.', 'error');
        e.target.value = '';
        return;
      }
      const fd = new FormData();
      fd.append('avatar', file);
      try {
        const res = await apiRequest('/api/profile/avatar', {
          method: 'POST',
          body: fd,
          isFormData: true,
          includePatientQuery: false
        });
        if (user) user.avatarUrl = res.avatarUrl;
        showToast('Profile photo updated.');
        refreshShell('settings');
        await renderSettingsPage();
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        e.target.value = '';
      }
    });

    container.querySelectorAll('[data-pick-view]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const viewMode = btn.getAttribute('data-pick-view');
        applyViewMode(viewMode);
        try {
          await apiRequest('/api/settings', {
            method: 'PUT',
            body: { viewMode },
            includePatientQuery: false
          });
          showToast(`View mode set to ${viewMode}.`);
          await renderSettingsPage();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-pick-theme]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const theme = btn.getAttribute('data-pick-theme');
        applyTheme(theme);
        refreshShell('settings');
        try {
          await apiRequest('/api/settings', {
            method: 'PUT',
            body: { theme },
            includePatientQuery: false
          });
          showToast('Theme saved.');
          await renderSettingsPage();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-pick-lang]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextLang = btn.getAttribute('data-pick-lang');
        applyLanguage(nextLang);
        refreshShell('settings');
        try {
          await apiRequest('/api/settings', {
            method: 'PUT',
            body: { language: nextLang },
            includePatientQuery: false
          });
          showToast('Language updated.');
          await renderSettingsPage();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelector('#mealTimesForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nextMealTimes = {
        breakfast: readTime12PickerById('mealTimeBreakfast') || '08:00',
        lunch: readTime12PickerById('mealTimeLunch') || '13:00',
        snacks: readTime12PickerById('mealTimeSnacks') || '17:00',
        dinner: readTime12PickerById('mealTimeDinner') || '20:00'
      };
      try {
        await apiRequest('/api/settings', {
          method: 'PUT',
          includePatientQuery: false,
          body: { mealTimes: nextMealTimes }
        });
        preferences.mealTimes = nextMealTimes;
        window.dispatchEvent(new CustomEvent('meditrack:settings-updated'));
        showToast('Meal alarm times saved.');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#reqNotifPermBtn')?.addEventListener('click', async () => {
      const res = await requestBrowserNotificationPermission();
      showToast(`Permission status: ${res}`);
      await renderSettingsPage();
    });

    const volSlider = container.querySelector('#setAlarmVolume');
    volSlider?.addEventListener('input', () => {
      const lbl = document.getElementById('alarmVolLabel');
      if (lbl) lbl.textContent = volSlider.value;
    });

    container.querySelector('#testVolumeToneBtn')?.addEventListener('click', () => {
      const tone = document.getElementById('setSoundTone').value;
      const vol = Number(document.getElementById('setAlarmVolume').value || 80);
      playAlarmRingtone(tone, vol, 1400);
    });

    container.querySelector('#testVoiceOverBtn')?.addEventListener('click', async () => {
      stopVoiceOverSpeech();
      const activeLang = document.documentElement.getAttribute('lang') || localStorage.getItem('meditrack_lang') || s.language || lang;
      const vol = Number(document.getElementById('setAlarmVolume').value || 80);
      const script = buildVoiceOverScript(activeLang, {
        patientName: acc.fullName || 'Lakshmi',
        periodKey: 'morning',
        time12: '08:30 AM',
        medicineFull: 'Atorvastatin 10 mg',
        foodInstruction: 'After Breakfast'
      });
      const info = await getVoiceSelectionInfo(activeLang);
      await speakSingleVoiceAlert(script, activeLang, vol);
      const voiceBadge = info.matchedVoiceName ? ` [${info.matchedVoiceName} (${info.matchedVoiceLang})]` : ` [${info.bcp47}]`;
      showToast(`Voice Preview${voiceBadge}: ${script}`);
    });

    const saveSound = async () => {
      const soundAlertsEnabled = document.getElementById('setSoundEnabled').checked;
      const voiceOverEnabled = document.getElementById('setVoiceOverEnabled').checked;
      const soundTone = document.getElementById('setSoundTone').value;
      const alarmVolume = Number(document.getElementById('setAlarmVolume').value || 80);
      try {
        await apiRequest('/api/settings', {
          method: 'PUT',
          includePatientQuery: false,
          body: { soundAlertsEnabled, voiceOverEnabled, soundTone, alarmVolume }
        });
        preferences.soundAlertsEnabled = soundAlertsEnabled;
        preferences.voiceOverEnabled = voiceOverEnabled;
        preferences.soundTone = soundTone;
        preferences.alarmVolume = alarmVolume;
        showToast('Voice-over, sound & volume preferences saved.');
      } catch (err) {
        showToast(err.message, 'error');
      }
    };
    container.querySelector('#setSoundEnabled')?.addEventListener('change', saveSound);
    container.querySelector('#setVoiceOverEnabled')?.addEventListener('change', saveSound);
    container.querySelector('#setSoundTone')?.addEventListener('change', saveSound);
    container.querySelector('#setAlarmVolume')?.addEventListener('change', saveSound);

    container.querySelector('#changePasswordForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await apiRequest('/api/auth/change-password', {
          method: 'POST',
          includePatientQuery: false,
          body: {
            currentPassword: document.getElementById('curPass').value,
            newPassword: document.getElementById('newPass').value
          }
        });
        e.target.reset();
        showToast(res.message);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  } catch (err) {
    container.innerHTML = `<div class="alert-box alert-danger">${escapeHtml(err.message)}</div>`;
  }
}

initAppShell('settings', renderSettingsPage);
