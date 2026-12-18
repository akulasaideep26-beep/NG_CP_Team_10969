// MediTrack Care – Push Notification Banner, Service Worker, Audio Unlock & 10-Second Alarm Sound Manager

import { apiRequest } from './api.js';
import { formatTime12 } from './time-utils.js';
import { t, translateMealName } from './translations.js';

let swRegistration = null;
let sharedAudioCtx = null;
let unlockListenersAttached = false;

export function attachAudioAutoplayUnlock() {
  if (unlockListenersAttached) return;
  unlockListenersAttached = true;

  const unlock = () => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
        sharedAudioCtx = new AudioCtx();
      }
      if (sharedAudioCtx.state === 'suspended') {
        sharedAudioCtx.resume().catch(() => {});
      }
    } catch {
      // ignore
    }
  };

  document.addEventListener('pointerdown', unlock, { passive: true });
  document.addEventListener('keydown', unlock, { passive: true });
}

export async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    swRegistration = await navigator.serviceWorker.register('/service-worker.js');
    return swRegistration;
  } catch (err) {
    console.warn('Service worker registration skipped:', err.message);
    return null;
  }
}

export function getBrowserNotificationStatus() {
  if (!('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function requestBrowserNotificationPermission() {
  if (!('Notification' in window)) return 'unsupported';
  return Notification.requestPermission();
}

function getToneNotes(tone) {
  if (tone === 'soft_bell') return [523.25, 659.25, 783.99];
  if (tone === 'calm_pulse') return [440, 554.37, 659.25];
  return [587.33, 783.99, 987.77];
}

function playSingleCycle(ctx, notes, gainLevel) {
  const now = ctx.currentTime;
  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + idx * 0.16);
    gain.gain.setValueAtTime(0.001, now + idx * 0.16);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.01, gainLevel), now + idx * 0.16 + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.16 + 0.42);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + idx * 0.16);
    osc.stop(now + idx * 0.16 + 0.45);
  });
}

/**
 * Plays the selected alarm ringtone repeatedly for up to durationMs (default 10s).
 * Returns a stop() handle so user actions silence the ringtone immediately.
 */
export function playAlarmRingtone(tone = 'gentle_chime', volumePct = 80, durationMs = 10000) {
  let stopped = false;
  let intervalId = null;
  let timeoutId = null;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (intervalId) clearInterval(intervalId);
    if (timeoutId) clearTimeout(timeoutId);
  };

  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return { stop };
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    const ctx = sharedAudioCtx;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const notes = getToneNotes(tone);
    const gainLevel = Math.min(0.24, Math.max(0.01, (Number(volumePct) || 80) / 450));

    playSingleCycle(ctx, notes, gainLevel);
    if (durationMs > 1200) {
      intervalId = setInterval(() => {
        if (!stopped && ctx && ctx.state === 'running') {
          playSingleCycle(ctx, notes, gainLevel);
        }
      }, 1500);
      timeoutId = setTimeout(stop, durationMs);
    } else {
      timeoutId = setTimeout(stop, 1000);
    }
  } catch {
    // Ignore Web Audio restriction before user gesture
  }

  return { stop };
}

export function playGentleAlertSound(tone = 'gentle_chime', volumePct = 80) {
  return playAlarmRingtone(tone, volumePct, 900);
}

export function triggerLocalBrowserNotification(title, body) {
  if (!('Notification' in window) || Notification.permission !== 'granted') {
    return false;
  }
  try {
    if (swRegistration && swRegistration.showNotification) {
      swRegistration.showNotification(title, {
        body,
        icon: '/assets/meditrack-icon.png',
        badge: '/assets/meditrack-icon.png',
        tag: `meditrack-care-${Date.now()}`
      });
    } else {
      new Notification(title, {
        body,
        icon: '/assets/meditrack-icon.png'
      });
    }
    return true;
  } catch {
    return false;
  }
}

function ensureBannerHost() {
  let host = document.getElementById('pushBannerHost');
  if (!host) {
    host = document.createElement('div');
    host.id = 'pushBannerHost';
    host.className = 'push-banner-container';
    const shell = document.querySelector('.app-shell') || document.body;
    shell.appendChild(host);
  }
  return host;
}

export function showPushBanner(options = {}) {
  const {
    reminderId = null,
    scheduleId = null,
    logId = null,
    medicineName = 'Metformin 500 mg',
    dosage = '1 tablet',
    scheduledTime = '20:30',
    mealContext = 'dinner',
    lang = 'en',
    soundEnabled = true,
    soundTone = 'gentle_chime',
    alarmVolume = 80,
    onActionCompleted = null
  } = options;

  if (soundEnabled) {
    playGentleAlertSound(soundTone, alarmVolume);
  }

  const host = ensureBannerHost();
  host.innerHTML = '';

  const banner = document.createElement('div');
  banner.className = 'push-banner';

  const mealSection =
    mealContext && mealContext !== 'none'
      ? `
      <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border-color);">
        <div class="muted-text" style="margin-bottom:6px;">
          ${t('mealPromptTitle', lang)}: <strong>${translateMealName(mealContext, lang)}</strong> — ${t('mealPromptAsk', lang)}
        </div>
        <div class="meal-btn-group">
          <button type="button" class="btn btn-sm btn-success" data-meal-answer="Yes">${t('btnYes', lang)}</button>
          <button type="button" class="btn btn-sm btn-danger" data-meal-answer="No">${t('btnNo', lang)}</button>
        </div>
      </div>`
      : '';

  const displaySched12 = formatTime12(scheduledTime) || scheduledTime;
  banner.innerHTML = `
    <div class="push-banner-head">
      <div class="push-banner-brand">
        <img src="/assets/meditrack-icon.png" alt="MediTrack Care" width="24" height="24" style="border-radius:6px;background:#fff;padding:2px;" />
        <span>${t('appName', lang)}</span>
        <span class="badge badge-neutral">${escapeHtml(displaySched12)}</span>
      </div>
      <button type="button" class="btn btn-sm btn-ghost" data-dismiss-banner aria-label="Close" style="min-height:28px;padding:2px 8px;">✕</button>
    </div>
    <div style="margin-bottom:10px;">
      <div style="font-weight:700;font-size:1rem;">${escapeHtml(medicineName)}</div>
      <div class="muted-text">${escapeHtml(dosage)} • ${escapeHtml(displaySched12)} IST</div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;">
      <button type="button" class="btn btn-sm btn-primary" data-dose-action="taken" style="flex:1;">${t('btnTaken', lang)}</button>
      <button type="button" class="btn btn-sm btn-secondary" data-dose-action="snooze" style="flex:1;">${t('btnSnooze', lang)}</button>
    </div>
    ${mealSection}
  `;

  host.appendChild(banner);

  banner.querySelector('[data-dismiss-banner]')?.addEventListener('click', () => {
    banner.remove();
  });

  banner.querySelectorAll('[data-dose-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const action = btn.getAttribute('data-dose-action');
      try {
        if (reminderId) {
          await apiRequest(`/api/reminders/${reminderId}`, { method: 'PUT', body: { action, snoozeMinutes: 10 } });
        } else if (logId) {
          await apiRequest(`/api/medication-logs/${logId}`, { method: 'PUT', body: { action, snoozeMinutes: 10 } });
        } else if (scheduleId) {
          await apiRequest('/api/medication-logs', {
            method: 'POST',
            body: { scheduleId, scheduledTime, action, snoozeMinutes: 10 }
          });
        }
        banner.remove();
        if (typeof onActionCompleted === 'function') onActionCompleted({ type: 'dose', action });
      } catch (err) {
        if (typeof onActionCompleted === 'function') onActionCompleted({ type: 'error', message: err.message });
      }
    });
  });

  banner.querySelectorAll('[data-meal-answer]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const status = btn.getAttribute('data-meal-answer');
      try {
        await apiRequest('/api/meals/checkin', {
          method: 'POST',
          body: { mealType: mealContext, status }
        });
        btn.classList.add('active');
        if (typeof onActionCompleted === 'function') onActionCompleted({ type: 'meal', mealType: mealContext, status });
      } catch (err) {
        if (typeof onActionCompleted === 'function') onActionCompleted({ type: 'error', message: err.message });
      }
    });
  });
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
