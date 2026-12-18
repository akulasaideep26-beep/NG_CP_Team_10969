// MediTrack Care – Real-Time IST Alarm Engine + 1-Minute Multilingual Voice-Over & Haptic Vibration

import { apiRequest } from './api.js';
import { attachAudioAutoplayUnlock, playAlarmRingtone, triggerLocalBrowserNotification } from './notifications.js';
import { syncISTClockNow } from './clock.js';
import { formatTime12, getISTNowParts, normalizeToHHMM } from './time-utils.js';
import {
  buildVoiceOverScript,
  getTimeOfDayPeriodKey,
  SPEECH_LANG_MAP,
  translateMealName
} from './translations.js';

export { normalizeToHHMM, getISTNowParts };

const ALARM_DURATION_MS = 60 * 1000;
const VIBRATION_PATTERN = [500, 250, 500, 250, 500];

let tickIntervalId = null;
let syncIntervalId = null;
let activeOverlayEl = null;
let activeAudioHandle = null;
let activeTtsAudioEl = null;
let activeVoiceRepeatTimers = [];
let activeVibrationIntervalId = null;
let activeAutoCloseTimeoutId = null;
let activeCountdownIntervalId = null;
let lastEvaluatedSecond = '';

let cachedReminders = [];
let cachedMeals = [];
let engineConfig = null;
let listenersBound = false;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getFiredSet() {
  try {
    return new Set(JSON.parse(sessionStorage.getItem('meditrack_fired_alarms') || '[]'));
  } catch {
    return new Set();
  }
}

function saveFiredSet(set) {
  sessionStorage.setItem('meditrack_fired_alarms', JSON.stringify([...set].slice(-200)));
}

function markAlarmFired(key) {
  const set = getFiredSet();
  set.add(key);
  saveFiredSet(set);
}

function getPermanentlySkippedSet() {
  try {
    return new Set(JSON.parse(sessionStorage.getItem('meditrack_skipped_doses') || '[]'));
  } catch {
    return new Set();
  }
}

function markDosePermanentlySkipped(reminderId) {
  if (!reminderId) return;
  const set = getPermanentlySkippedSet();
  set.add(String(reminderId));
  sessionStorage.setItem('meditrack_skipped_doses', JSON.stringify([...set]));
}

function getSnoozeMap() {
  try {
    return JSON.parse(localStorage.getItem('meditrack_snooze_map') || '{}');
  } catch {
    return {};
  }
}

function getSkipFollowUpMap() {
  try {
    return JSON.parse(localStorage.getItem('meditrack_skip_followup_map') || '{}');
  } catch {
    return {};
  }
}

function makeSkipKey(payload = {}) {
  return String(payload.logId || payload.scheduleId || payload.id || payload.medicineName || 'dose');
}

function setSkipFollowUp(payload = {}, minutes = 10) {
  const map = getSkipFollowUpMap();
  const key = makeSkipKey(payload);
  map[key] = {
    dueAt: Date.now() + minutes * 60 * 1000,
    payload
  };
  localStorage.setItem('meditrack_skip_followup_map', JSON.stringify(map));
}

function clearSkipFollowUp({ scheduleId = null, logId = null, id = null } = {}) {
  const map = getSkipFollowUpMap();
  let changed = false;
  for (const [k, entry] of Object.entries(map)) {
    const p = entry?.payload || {};
    if (
      (logId && (k === String(logId) || Number(p.logId) === Number(logId))) ||
      (scheduleId && Number(p.scheduleId) === Number(scheduleId)) ||
      (id && (k === String(id) || Number(p.id) === Number(id)))
    ) {
      delete map[k];
      changed = true;
    }
  }
  if (changed) {
    localStorage.setItem('meditrack_skip_followup_map', JSON.stringify(map));
  }
}

function setLocalSnooze(reminderId, alarmPayload, minutes = 10) {
  if (!reminderId) return;
  const map = getSnoozeMap();
  map[String(reminderId)] = {
    dueAt: Date.now() + minutes * 60 * 1000,
    payload: alarmPayload
  };
  localStorage.setItem('meditrack_snooze_map', JSON.stringify(map));
}

function clearLocalSnooze(reminderId) {
  if (!reminderId) return;
  const map = getSnoozeMap();
  delete map[String(reminderId)];
  localStorage.setItem('meditrack_snooze_map', JSON.stringify(map));
}

function resetLocksForScheduleOrMeal({ resetScheduleId = null, resetMealType = null } = {}) {
  const fired = getFiredSet();
  const nextFired = new Set();
  for (const key of fired) {
    if (resetScheduleId && key.startsWith(`${resetScheduleId}_`)) continue;
    if (resetMealType && key.startsWith('meal_')) {
      if (resetMealType === 'all' || key.startsWith(`meal_${resetMealType}_`)) continue;
    }
    nextFired.add(key);
  }
  saveFiredSet(nextFired);

  if (resetScheduleId) {
    const snoozeMap = getSnoozeMap();
    const skipped = getPermanentlySkippedSet();
    for (const [remId, entry] of Object.entries(snoozeMap)) {
      if (entry?.payload?.scheduleId === Number(resetScheduleId)) {
        delete snoozeMap[remId];
        skipped.delete(remId);
      }
    }
    localStorage.setItem('meditrack_snooze_map', JSON.stringify(snoozeMap));
    sessionStorage.setItem('meditrack_skipped_doses', JSON.stringify([...skipped]));
  }
}

function triggerHapticVibration() {
  try {
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) {
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(VIBRATION_PATTERN);
    }
  } catch {
    // Ignore unsupported devices
  }
}

function stopHapticVibration() {
  try {
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) {
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(0);
    }
  } catch {
    // ignore
  }
}

export function stopVoiceOverSpeech() {
  activeVoiceRepeatTimers.forEach((tid) => clearTimeout(tid));
  activeVoiceRepeatTimers = [];
  if (activeTtsAudioEl) {
    try {
      activeTtsAudioEl.pause();
      activeTtsAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
    activeTtsAudioEl = null;
  }
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // ignore
  }
}

const LANGUAGE_VOICE_HINTS = {
  en: ['india', 'neerja', 'ravi', 'heera', 'prabhat', 'google us english', 'english'],
  te: ['telugu', 'తెలుగు', 'shruti', 'mohan'],
  hi: ['hindi', 'हिन्दी', 'swara', 'madhur', 'lekha', 'hemant', 'kalpana'],
  ta: ['tamil', 'தமிழ்', 'pallavi', 'valluvar'],
  kn: ['kannada', 'ಕನ್ನಡ', 'sapna', 'gagan'],
  ml: ['malayalam', 'മലയാളം', 'sobhana', 'midhun'],
  mr: ['marathi', 'मराठी', 'aarohi', 'manohar'],
  bn: ['bengali', 'bangla', 'বাংলা', 'tanishaa', 'bashkar']
};

function isPreferredNaturalVoice(v) {
  return /natural|neural|google|online|microsoft/i.test(v?.name || '');
}

async function getAvailableVoicesAsync(timeoutMs = 500) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  let voices = window.speechSynthesis.getVoices() || [];
  if (voices.length) return voices;

  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve(window.speechSynthesis.getVoices() || []);
    };
    const prev = window.speechSynthesis.onvoiceschanged;
    window.speechSynthesis.onvoiceschanged = (...args) => {
      if (typeof prev === 'function') {
        try { prev(...args); } catch { /* ignore */ }
      }
      done();
    };
    setTimeout(done, timeoutMs);
  });
}

function pickVoiceForLanguage(lang = 'en', bcp47 = 'en-IN', voicesList = null) {
  try {
    const voices = voicesList || window.speechSynthesis?.getVoices?.() || [];
    if (!voices.length) return null;
    const lowerBcp = bcp47.toLowerCase();
    const prefix = lowerBcp.split('-')[0];
    const hints = LANGUAGE_VOICE_HINTS[lang] || LANGUAGE_VOICE_HINTS[prefix] || [];

    const exactMatches = voices.filter((v) => v.lang.toLowerCase() === lowerBcp);
    if (exactMatches.length) {
      return exactMatches.find(isPreferredNaturalVoice) || exactMatches[0];
    }

    const prefixMatches = voices.filter((v) => {
      const vl = v.lang.toLowerCase();
      return vl.startsWith(prefix + '-') || vl === prefix;
    });
    if (prefixMatches.length) {
      return prefixMatches.find(isPreferredNaturalVoice) || prefixMatches[0];
    }

    const nameMatches = voices.filter((v) => {
      const vn = (v.name || '').toLowerCase();
      return hints.some((h) => vn.includes(h));
    });
    if (nameMatches.length) {
      return nameMatches.find(isPreferredNaturalVoice) || nameMatches[0];
    }

    // For English only, fall back to any English voice; NEVER force an English voice onto Telugu/Hindi/Indian scripts!
    if (prefix === 'en') {
      return voices.find((v) => v.lang.toLowerCase().startsWith('en')) || null;
    }
    return null;
  } catch {
    return null;
  }
}

export async function getVoiceSelectionInfo(lang = 'en') {
  const effective = SPEECH_LANG_MAP[lang] ? lang : 'en';
  const bcp47 = SPEECH_LANG_MAP[effective] || 'en-IN';
  const voices = await getAvailableVoicesAsync(400);
  const chosen = pickVoiceForLanguage(effective, bcp47, voices);
  return {
    lang: effective,
    bcp47,
    matchedVoiceName: chosen?.name || null,
    matchedVoiceLang: chosen?.lang || null,
    nativeBrowserMatch: Boolean(chosen),
    totalBrowserVoices: voices.length
  };
}

async function tryServerTtsFallback(text, lang, volumePct) {
  try {
    const qs = new URLSearchParams({ lang, text }).toString();
    const token = localStorage.getItem('meditrack_token') || '';
    const res = await fetch(`/api/reminders/tts?${qs}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include'
    });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('audio/')) return false;
    const blob = await res.blob();
    if (!blob || blob.size < 256) return false;
    const audioUrl = URL.createObjectURL(blob);
    const audio = new Audio(audioUrl);
    audio.volume = Math.min(1, Math.max(0.25, (Number(volumePct) || 90) / 100));
    activeTtsAudioEl = audio;
    audio.addEventListener('ended', () => URL.revokeObjectURL(audioUrl), { once: true });
    audio.addEventListener('error', () => URL.revokeObjectURL(audioUrl), { once: true });
    await audio.play();
    return true;
  } catch {
    return false;
  }
}

export async function speakSingleVoiceAlert(text, lang = 'en', volumePct = 90) {
  if (typeof window === 'undefined' || !text) return false;
  const activeLang = SPEECH_LANG_MAP[lang] ? lang : localStorage.getItem('meditrack_lang') || 'en';
  const bcp47 = SPEECH_LANG_MAP[activeLang] || 'en-IN';

  try {
    const voices = await getAvailableVoicesAsync(450);
    const chosenVoice = pickVoiceForLanguage(activeLang, bcp47, voices);

    // If browser lacks an installed Indian language voice, try natural neural TTS audio endpoint first
    if (!chosenVoice && activeLang !== 'en') {
      const playedServerTts = await tryServerTtsFallback(text, activeLang, volumePct);
      if (playedServerTts) return true;
    }

    if (!('speechSynthesis' in window)) return false;

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = bcp47;
    utterance.rate = 0.92;
    utterance.pitch = 1.0;
    utterance.volume = Math.min(1, Math.max(0.25, (Number(volumePct) || 90) / 100));
    if (chosenVoice) {
      utterance.voice = chosenVoice;
    }

    window.speechSynthesis.cancel();
    setTimeout(() => {
      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        // ignore speech synthesis errors
      }
    }, 45);
    return true;
  } catch {
    return false;
  }
}

/**
 * Repeats the localized voice-over alert a minimum of 3 times over 60 seconds (0.8s, 20s, 40s).
 */
function startOneMinuteVoiceOver(scriptText, lang, volumePct) {
  stopVoiceOverSpeech();
  if (!scriptText) return;

  [800, 20000, 40000].forEach((delayMs) => {
    const tid = setTimeout(() => {
      if (activeOverlayEl) {
        speakSingleVoiceAlert(scriptText, lang, volumePct);
      }
    }, delayMs);
    activeVoiceRepeatTimers.push(tid);
  });
}

export function closeActiveAlarmOverlay() {
  if (activeAudioHandle) {
    activeAudioHandle.stop();
    activeAudioHandle = null;
  }
  stopVoiceOverSpeech();
  stopHapticVibration();
  if (activeVibrationIntervalId) {
    clearInterval(activeVibrationIntervalId);
    activeVibrationIntervalId = null;
  }
  if (activeAutoCloseTimeoutId) {
    clearTimeout(activeAutoCloseTimeoutId);
    activeAutoCloseTimeoutId = null;
  }
  if (activeCountdownIntervalId) {
    clearInterval(activeCountdownIntervalId);
    activeCountdownIntervalId = null;
  }
  if (activeOverlayEl) {
    activeOverlayEl.remove();
    activeOverlayEl = null;
  }
}

export function showMedicationAlarmOverlay(alarmData = {}, ctx = {}) {
  closeActiveAlarmOverlay();

  const {
    id = null,
    scheduleId = null,
    logId = null,
    medicineName = 'Atorvastatin',
    strength = '10 mg',
    dosage = '1 tablet',
    foodInstruction = 'After Food',
    scheduledTime = getISTNowParts().hhmm,
    imageUrl = null,
    isTest = false
  } = alarmData;

  const { user = {}, preferences = {}, lang = 'en', onActionCompleted = null, showToast = null } = ctx;
  const effectiveLang =
    document.documentElement.getAttribute('lang') ||
    localStorage.getItem('meditrack_lang') ||
    preferences.language ||
    lang ||
    'en';
  const displaySched12 = formatTime12(scheduledTime) || scheduledTime;
  const ist = getISTNowParts();
  const periodKey = getTimeOfDayPeriodKey(ist.hourNum);

  const patientName = user.fullName || 'Patient';
  const hasStrengthInName = strength && String(medicineName).toLowerCase().includes(String(strength).toLowerCase());
  const medFull = hasStrengthInName ? String(medicineName).trim() : [medicineName, strength].filter(Boolean).join(' ').trim();
  const schedHour = Number((normalizeToHHMM(scheduledTime) || '').split(':')[0]);
  const schedPeriodKey = Number.isFinite(schedHour) ? getTimeOfDayPeriodKey(schedHour) : periodKey;
  const voiceScript = buildVoiceOverScript(effectiveLang, {
    patientName,
    periodKey: schedPeriodKey,
    time12: displaySched12,
    medicineFull: medFull,
    foodInstruction
  });

  // 1-Minute Haptic Vibration ([500, 250, 500, 250, 500]) + repeated pulse
  triggerHapticVibration();
  activeVibrationIntervalId = setInterval(() => {
    if (activeOverlayEl) triggerHapticVibration();
  }, 15000);

  // Brief opening chime (1.2s) when voice-over is enabled so spoken voice is never drowned out
  if (preferences.soundAlertsEnabled !== false) {
    const ringDuration = preferences.voiceOverEnabled !== false ? 1200 : ALARM_DURATION_MS;
    activeAudioHandle = playAlarmRingtone(
      preferences.soundTone || 'gentle_chime',
      preferences.alarmVolume ?? 80,
      ringDuration
    );
  }

  triggerLocalBrowserNotification(
    `MEDICATION REMINDER • ${displaySched12} IST`,
    `${medFull} (${dosage}) — ${foodInstruction}`
  );

  const overlay = document.createElement('div');
  overlay.id = 'globalAlarmOverlay';
  overlay.className = 'fullscreen-alarm-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Medication Reminder Alarm');

  const photoHtml = imageUrl
    ? `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(medicineName)}" />`
    : `<div style="display:flex;flex-direction:column;align-items:center;gap:8px;color:#DDD6FE;">
         <svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/><path d="m8.5 8.5 7 7"/></svg>
         <span style="font-size:0.78rem;font-weight:700;">Verify Tablet Strip</span>
       </div>`;

  overlay.innerHTML = `
    <div class="smartphone-alarm-card">
      <div class="alarm-pill-header">
        <span>MEDICATION VOICE ALARM</span>
        <span id="alarmCountdownSec" class="tabular-nums">• 60s</span>
        ${isTest ? '<span>• TEST</span>' : ''}
      </div>

      <div>
        <div class="alarm-live-clock" id="alarmLiveClock">${escapeHtml(ist.displayTime12)}</div>
        <div id="alarmLiveDate" style="font-size:0.84rem;color:#C4B5FD;margin-top:4px;">${escapeHtml(ist.displayDate)} (IST)</div>
      </div>

      <div class="alarm-photo-frame pulse-ring" title="Uploaded Medicine Packaging Photo">${photoHtml}</div>

      <div>
        <h2 class="alarm-med-title">${escapeHtml(medicineName)} ${strength && !hasStrengthInName ? `<span>${escapeHtml(strength)}</span>` : ''}</h2>
        <div class="alarm-med-meta">
          <div><strong>Time:</strong> ${escapeHtml(displaySched12)} IST • <strong>Dosage:</strong> ${escapeHtml(dosage)}</div>
          <div style="margin-top:4px;"><strong>When to Take:</strong> ${escapeHtml(foodInstruction)}</div>
        </div>
        <div class="alarm-voice-banner" id="alarmVoiceBanner">
          <span>🔊 ${escapeHtml(voiceScript)}</span>
        </div>
      </div>

      <div class="alarm-actions-stack">
        <button type="button" class="alarm-btn-yes" data-alarm-action="taken">
          ✓ Yes — Mark as Taken
        </button>
        <div class="alarm-actions-row">
          <button type="button" class="alarm-btn-snooze" data-alarm-action="snooze">
            Snooze 10 Min
          </button>
          <button type="button" class="alarm-btn-skip" data-alarm-action="skip">
            Skip Dose
          </button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  activeOverlayEl = overlay;
  syncISTClockNow();

  // Start 1-minute multilingual voice-over repeating >=3 times (0s, 20s, 40s)
  if (preferences.voiceOverEnabled !== false) {
    startOneMinuteVoiceOver(voiceScript, effectiveLang, preferences.alarmVolume ?? 90);
  }

  let remainingSec = 60;
  const cdEl = overlay.querySelector('#alarmCountdownSec');
  activeCountdownIntervalId = setInterval(() => {
    remainingSec = Math.max(0, remainingSec - 1);
    if (cdEl) cdEl.textContent = `• ${remainingSec}s`;
  }, 1000);

  activeAutoCloseTimeoutId = setTimeout(() => {
    closeActiveAlarmOverlay();
  }, ALARM_DURATION_MS + 500);

  overlay.querySelectorAll('[data-alarm-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const action = btn.getAttribute('data-alarm-action');
      closeActiveAlarmOverlay();

      if (action === 'snooze' && id) {
        setLocalSnooze(
          id,
          { id, scheduleId, medicineName, strength, dosage, foodInstruction, scheduledTime, imageUrl },
          10
        );
      } else if (action === 'skip') {
        if (id) clearLocalSnooze(id);
        setSkipFollowUp(
          { id, scheduleId, logId, medicineName, strength, dosage, foodInstruction, scheduledTime, imageUrl },
          10
        );
      } else {
        if (id) clearLocalSnooze(id);
        clearSkipFollowUp({ scheduleId, logId, id });
      }

      try {
        if (id) {
          await apiRequest(`/api/reminders/${id}`, {
            method: 'PUT',
            body: { action, snoozeMinutes: 10 }
          });
        } else if (logId) {
          await apiRequest(`/api/medication-logs/${logId}`, {
            method: 'PUT',
            body: { action, snoozeMinutes: 10 }
          });
        }

        const msg =
          action === 'taken'
            ? `${medicineName} marked as Taken.`
            : action === 'snooze'
            ? `${medicineName} snoozed for 10 minutes.`
            : `${medicineName} (${displaySched12}) marked as Skipped.`;
        if (typeof showToast === 'function') showToast(msg);
        await syncAlarmQueue();
        if (typeof onActionCompleted === 'function') await onActionCompleted({ type: 'dose', action });
      } catch (err) {
        if (typeof showToast === 'function') showToast(err.message, 'error');
      }
    });
  });
}

export function showMealAlarmOverlay(mealData = {}, ctx = {}) {
  closeActiveAlarmOverlay();

  const { mealType = 'lunch', scheduledTime = '13:00', isTest = false } = mealData;
  const { preferences = {}, lang = 'en', onActionCompleted = null, showToast = null } = ctx;
  const effectiveLang =
    document.documentElement.getAttribute('lang') ||
    localStorage.getItem('meditrack_lang') ||
    preferences.language ||
    lang ||
    'en';
  const mealLabel = translateMealName(mealType, effectiveLang);
  const displaySched12 = formatTime12(scheduledTime) || scheduledTime;

  triggerHapticVibration();
  if (preferences.soundAlertsEnabled !== false) {
    activeAudioHandle = playAlarmRingtone(preferences.soundTone || 'gentle_chime', preferences.alarmVolume ?? 80, 15000);
  }

  triggerLocalBrowserNotification(
    `MEAL CHECK-IN • ${displaySched12} IST`,
    `${mealLabel}: Did you take your food?`
  );

  const ist = getISTNowParts();
  const overlay = document.createElement('div');
  overlay.id = 'globalAlarmOverlay';
  overlay.className = 'fullscreen-alarm-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');

  overlay.innerHTML = `
    <div class="smartphone-alarm-card">
      <div class="alarm-pill-header">
        <span>MEAL CHECK-IN ALARM</span>
        ${isTest ? '<span>• TEST</span>' : ''}
      </div>

      <div>
        <div class="alarm-live-clock" id="alarmLiveClock">${escapeHtml(ist.displayTime12)}</div>
        <div id="alarmLiveDate" style="font-size:0.84rem;color:#C4B5FD;margin-top:4px;">${escapeHtml(mealLabel)} Time (${escapeHtml(displaySched12)} IST)</div>
      </div>

      <div class="alarm-photo-frame pulse-ring">
        <img src="/assets/images/meal-${escapeHtml(mealType)}.jpg" alt="${escapeHtml(mealLabel)}" />
      </div>

      <div>
        <h2 class="alarm-med-title">Did you take your food?</h2>
        <div class="alarm-med-meta">
          Confirm your <strong>${escapeHtml(mealLabel)}</strong> check-in to keep meals and tablet timing synchronized.
        </div>
      </div>

      <div class="alarm-actions-stack">
        <button type="button" class="alarm-btn-yes" data-meal-alarm="Yes">✓ Yes, I ate</button>
        <button type="button" class="alarm-btn-snooze" style="width:100%;" data-meal-alarm="No">✕ No, not yet</button>
        <button type="button" class="alarm-btn-skip" style="width:100%;" data-meal-dismiss>Dismiss</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  activeOverlayEl = overlay;
  syncISTClockNow();

  overlay.querySelector('[data-meal-dismiss]')?.addEventListener('click', () => {
    closeActiveAlarmOverlay();
  });

  overlay.querySelectorAll('[data-meal-alarm]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const status = btn.getAttribute('data-meal-alarm');
      closeActiveAlarmOverlay();
      try {
        await apiRequest('/api/meals/checkin', {
          method: 'POST',
          body: { mealType, status }
        });
        if (typeof showToast === 'function') showToast(`${mealLabel} marked as ${status}.`);
        await syncAlarmQueue();
        if (typeof onActionCompleted === 'function') await onActionCompleted({ type: 'meal', mealType, status });
      } catch (err) {
        if (typeof showToast === 'function') showToast(err.message, 'error');
      }
    });
  });
}

function evaluateAlarmsTick() {
  if (activeOverlayEl || !engineConfig) return;
  const { user, preferences, lang } = engineConfig.getState();
  if (!user) return;

  const ist = getISTNowParts();
  if (ist.hhmmss === lastEvaluatedSecond) return;
  lastEvaluatedSecond = ist.hhmmss;

  const fired = getFiredSet();
  const skippedSet = getPermanentlySkippedSet();
  const snoozeMap = getSnoozeMap();
  const skipFollowMap = getSkipFollowUpMap();
  const nowMs = Date.now();

  // Check 10-minute auto follow-up notifications for skipped medicines (unless already Marked Taken)
  for (const [sKey, entry] of Object.entries(skipFollowMap)) {
    const p = entry?.payload || {};
    const matchingRem = cachedReminders.find(
      (r) =>
        (p.id && Number(r.id) === Number(p.id)) ||
        (p.scheduleId && Number(r.schedule_id) === Number(p.scheduleId) && normalizeToHHMM(r.reminder_time) === normalizeToHHMM(p.scheduledTime))
    );
    if (matchingRem && matchingRem.status === 'Taken') {
      clearSkipFollowUp({ scheduleId: p.scheduleId, logId: p.logId, id: p.id });
      continue;
    }
    if (entry?.dueAt && nowMs >= entry.dueAt) {
      delete skipFollowMap[sKey];
      localStorage.setItem('meditrack_skip_followup_map', JSON.stringify(skipFollowMap));
      showMedicationAlarmOverlay(
        {
          id: matchingRem?.id || p.id || null,
          scheduleId: p.scheduleId || matchingRem?.schedule_id || null,
          logId: p.logId || null,
          medicineName: p.medicineName || matchingRem?.medicine_name || 'Medication',
          strength: p.strength || matchingRem?.strength || '',
          dosage: p.dosage || matchingRem?.dosage || '1 tablet',
          foodInstruction: p.foodInstruction || matchingRem?.food_instruction || 'After Food',
          scheduledTime: normalizeToHHMM(p.scheduledTime) || ist.hhmm,
          imageUrl: p.imageUrl || matchingRem?.image_url || null
        },
        { user, preferences, lang, onActionCompleted: engineConfig.onActionCompleted, showToast: engineConfig.showToast }
      );
      return;
    }
  }

  for (const r of cachedReminders) {
    if (skippedSet.has(String(r.id))) continue;
    const remHHMM = normalizeToHHMM(r.reminder_time);
    const medKeyId = r.schedule_id || r.id;
    const compositeKey = `${medKeyId}_${ist.isoDate}_${remHHMM}`;

    const snoozeEntry = snoozeMap[String(r.id)];
    const localDueAt = typeof snoozeEntry === 'number' ? snoozeEntry : snoozeEntry?.dueAt;
    const serverSnoozeStr = r.snooze_until || r.snoozed_until;
    const serverDueAt = serverSnoozeStr ? new Date(serverSnoozeStr.replace(' ', 'T') + '+05:30').getTime() : null;

    const isSnoozedDue =
      r.status === 'Snoozed' &&
      ((localDueAt && nowMs >= localDueAt) || (serverDueAt && nowMs >= serverDueAt));
    const snoozeKey = `snooze_${r.id}_${ist.isoDate}_${ist.hhmm}`;
    const isScheduledDue = (r.status === 'Scheduled' || r.status === 'Pending') && remHHMM === ist.hhmm;

    if (isScheduledDue && !fired.has(compositeKey)) {
      markAlarmFired(compositeKey);
      showMedicationAlarmOverlay(
        {
          id: r.id,
          scheduleId: r.schedule_id,
          medicineName: r.medicine_name || r.title,
          strength: r.strength || '',
          dosage: r.dosage || '1 tablet',
          foodInstruction: r.food_instruction || 'After Food',
          scheduledTime: remHHMM,
          imageUrl: r.image_url || null
        },
        { user, preferences, lang, onActionCompleted: engineConfig.onActionCompleted, showToast: engineConfig.showToast }
      );
      return;
    }

    if (isSnoozedDue && !fired.has(snoozeKey)) {
      markAlarmFired(snoozeKey);
      clearLocalSnooze(r.id);
      showMedicationAlarmOverlay(
        {
          id: r.id,
          scheduleId: r.schedule_id,
          medicineName: r.medicine_name || r.title,
          strength: r.strength || '',
          dosage: r.dosage || '1 tablet',
          foodInstruction: r.food_instruction || 'After Food',
          scheduledTime: remHHMM || ist.hhmm,
          imageUrl: r.image_url || null
        },
        { user, preferences, lang, onActionCompleted: engineConfig.onActionCompleted, showToast: engineConfig.showToast }
      );
      return;
    }
  }

  for (const [remId, entry] of Object.entries(snoozeMap)) {
    if (skippedSet.has(remId)) continue;
    const dueAt = typeof entry === 'number' ? entry : entry?.dueAt;
    const snoozeKey = `snooze_${remId}_${ist.isoDate}_${ist.hhmm}`;
    if (dueAt && nowMs >= dueAt && entry?.payload && !fired.has(snoozeKey)) {
      markAlarmFired(snoozeKey);
      clearLocalSnooze(remId);
      showMedicationAlarmOverlay(entry.payload, {
        user,
        preferences,
        lang,
        onActionCompleted: engineConfig.onActionCompleted,
        showToast: engineConfig.showToast
      });
      return;
    }
  }

  const mealTimes = preferences.mealTimes || { breakfast: '08:00', lunch: '13:00', snacks: '17:00', dinner: '20:00' };
  const pendingMeals = cachedMeals.filter((m) => m.status === 'Pending');
  for (const m of pendingMeals) {
    const targetHHMM = normalizeToHHMM(mealTimes[m.meal_type]);
    if (!targetHHMM) continue;
    const mealKey = `meal_${m.meal_type}_${ist.isoDate}_${targetHHMM}`;
    if (targetHHMM === ist.hhmm && !fired.has(mealKey)) {
      markAlarmFired(mealKey);
      showMealAlarmOverlay(
        { mealType: m.meal_type, scheduledTime: targetHHMM },
        { preferences, lang, onActionCompleted: engineConfig.onActionCompleted, showToast: engineConfig.showToast }
      );
      return;
    }
  }
}

export async function syncAlarmQueue(options = {}) {
  if (!engineConfig) return;
  const { user } = engineConfig.getState();
  if (!user) return;

  if (options.resetScheduleId || options.resetMealType) {
    resetLocksForScheduleOrMeal(options);
  }

  try {
    const [remRes, mealsRes] = await Promise.all([
      apiRequest('/api/reminders').catch(() => null),
      apiRequest('/api/meals').catch(() => null)
    ]);
    if (remRes?.reminders) cachedReminders = remRes.reminders;
    if (mealsRes?.todayMeals) cachedMeals = mealsRes.todayMeals;
    lastEvaluatedSecond = '';
    evaluateAlarmsTick();
  } catch {
    // Ignore background sync failures for restricted caregiver permissions
  }
}

export function initGlobalAlarmEngine({ getState, onActionCompleted, showToast }) {
  engineConfig = { getState, onActionCompleted, showToast };
  attachAudioAutoplayUnlock();
  try {
    window.speechSynthesis?.getVoices?.();
    if (window.speechSynthesis && typeof window.speechSynthesis.onvoiceschanged !== 'undefined') {
      window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
    }
  } catch {
    // ignore
  }

  if (!listenersBound) {
    listenersBound = true;
    window.addEventListener('meditrack:schedules-updated', (e) => {
      syncAlarmQueue({ resetScheduleId: e?.detail?.scheduleId || null });
    });
    window.addEventListener('meditrack:dose-skipped', (e) => {
      if (e?.detail) {
        setSkipFollowUp(e.detail, 10);
      }
    });
    window.addEventListener('meditrack:dose-taken', (e) => {
      if (e?.detail) {
        clearSkipFollowUp(e.detail);
      }
    });
    window.addEventListener('meditrack:settings-updated', () => {
      syncAlarmQueue({ resetMealType: 'all' });
    });
  }

  if (tickIntervalId) clearInterval(tickIntervalId);
  if (syncIntervalId) clearInterval(syncIntervalId);

  syncAlarmQueue();
  syncIntervalId = setInterval(() => syncAlarmQueue(), 15000);
  tickIntervalId = setInterval(() => evaluateAlarmsTick(), 250);
}
