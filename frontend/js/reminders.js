// MediTrack Care – Clean Decluttered Reminders + 1-Minute Voice/Vibration Alarm + Weekly & Monthly Adherence Report

import { apiRequest } from './api.js';
import { escapeHtml, getState, initAppShell, renderIcons, setNotificationBadgeCount, showToast } from './app.js';
import { formatTime12 } from './time-utils.js';
import {
  getBrowserNotificationStatus,
  playAlarmRingtone,
  requestBrowserNotificationPermission,
  showPushBanner,
  triggerLocalBrowserNotification
} from './notifications.js';
import { showMealAlarmOverlay, showMedicationAlarmOverlay } from './alarm-engine.js';
import { t, translateFoodInstruction, translateMealName } from './translations.js';

let activeSoundTestHandle = null;
let adherencePeriod = 'weekly'; // 'weekly' | 'monthly'
let adherenceChartInstance = null;

const ADHERENCE_I18N = {
  en: {
    reportTitle: 'Weekly & Monthly Adherence Report',
    weeklyTab: 'Weekly Report (7 Days)',
    monthlyTab: 'Monthly Report (4 Weeks)',
    medTaken: 'Medicines Taken',
    medSkipped: 'Medicines Skipped',
    mealYes: 'Meals Taken (Yes)',
    mealNo: 'Meals Not Taken (No)',
    adherenceLabel: 'Adherence',
    weekPrefix: 'Week',
    days: { Sun: 'Sun', Mon: 'Mon', Tue: 'Tue', Wed: 'Wed', Thu: 'Thu', Fri: 'Fri', Sat: 'Sat' }
  },
  te: {
    reportTitle: 'వారపు & నెలవారీ ఆరోగ్య నివేదిక',
    weeklyTab: 'వారపు నివేదిక (7 రోజులు)',
    monthlyTab: 'నెలవారీ నివేదిక (4 వారాలు)',
    medTaken: 'తీసుకున్న మందులు',
    medSkipped: 'దాటివేసిన మందులు',
    mealYes: 'తిన్న భోజనాలు (అవును)',
    mealNo: 'తినని భోజనాలు (కాదు)',
    adherenceLabel: 'నిబద్ధత',
    weekPrefix: 'వారం',
    days: { Sun: 'ఆది', Mon: 'సోమ', Tue: 'మంగళ', Wed: 'బుధ', Thu: 'గురు', Fri: 'శుక్ర', Sat: 'శని' }
  },
  hi: {
    reportTitle: 'साप्ताहिक और मासिक स्वास्थ्य रिपोर्ट',
    weeklyTab: 'साप्ताहिक रिपोर्ट (7 दिन)',
    monthlyTab: 'मासिक रिपोर्ट (4 सप्ताह)',
    medTaken: 'ली गई दवाएं',
    medSkipped: 'छोड़ी गई दवाएं',
    mealYes: 'किया गया भोजन (हाँ)',
    mealNo: 'नहीं किया भोजन (नहीं)',
    adherenceLabel: 'पालन',
    weekPrefix: 'सप्ताह',
    days: { Sun: 'रवि', Mon: 'सोम', Tue: 'मंगल', Wed: 'बुध', Thu: 'गुरु', Fri: 'शुक्र', Sat: 'शनि' }
  },
  ta: {
    reportTitle: 'வார & மாத சுகாதார அறிக்கை',
    weeklyTab: 'வார அறிக்கை (7 நாட்கள்)',
    monthlyTab: 'மாத அறிக்கை (4 வாரம்)',
    medTaken: 'எடுத்த மருந்துகள்',
    medSkipped: 'தவிர்த்த மருந்துகள்',
    mealYes: 'சாப்பிட்ட உணவு (ஆம்)',
    mealNo: 'சாப்பிடாத உணவு (இல்லை)',
    adherenceLabel: 'கடைப்பிடிப்பு',
    weekPrefix: 'வாரம்',
    days: { Sun: 'ஞாயி', Mon: 'திங்', Tue: 'செவ்', Wed: 'புத', Thu: 'வியா', Fri: 'வெள்', Sat: 'சனி' }
  },
  kn: {
    reportTitle: 'ವಾರ ಮತ್ತು ಮಾಸಿಕ ಆರೋಗ್ಯ ವರದಿ',
    weeklyTab: 'ವಾರದ ವರದಿ (7 ದಿನ)',
    monthlyTab: 'ಮಾಸಿಕ ವರದಿ (4 ವಾರ)',
    medTaken: 'ತೆಗೆದುಕೊಂಡ ಮಾತ್ರೆಗಳು',
    medSkipped: 'ಬಿಟ್ಟ ಮಾತ್ರೆಗಳು',
    mealYes: 'ತಿಂದ ಊಟ (ಹೌದು)',
    mealNo: 'ತಿನ್ನದ ಊಟ (ಇಲ್ಲ)',
    adherenceLabel: 'ಪಾಲನೆ',
    weekPrefix: 'ವಾರ',
    days: { Sun: 'ಭಾನು', Mon: 'ಸೋಮ', Tue: 'ಮಂಗಳ', Wed: 'ಬುಧ', Thu: 'ಗುರು', Fri: 'ಶುಕ್ರ', Sat: 'ಶನಿ' }
  },
  ml: {
    reportTitle: 'പ്രതിവാര & പ്രതിമാസ ആരോഗ്യ റിപ്പോർട്ട്',
    weeklyTab: 'പ്രതിവാര റിപ്പോർട്ട് (7 ദിവസം)',
    monthlyTab: 'പ്രതിമാസ റിപ്പോർട്ട് (4 ആഴ്ച)',
    medTaken: 'കഴിച്ച മരുന്നുകൾ',
    medSkipped: 'ഒഴിവാക്കിയ മരുന്നുകൾ',
    mealYes: 'കഴിച്ച ഭക്ഷണം (അതെ)',
    mealNo: 'കഴിക്കാത്ത ഭക്ഷണം (ഇല്ല)',
    adherenceLabel: 'കൃത്യത',
    weekPrefix: 'ആഴ്ച',
    days: { Sun: 'ഞായർ', Mon: 'തിങ്കൾ', Tue: 'ചൊവ്വ', Wed: 'ബുധൻ', Thu: 'വ്യാഴം', Fri: 'വെള്ളി', Sat: 'ശനി' }
  },
  mr: {
    reportTitle: 'साप्ताहिक आणि मासिक आरोग्य अहवाल',
    weeklyTab: 'साप्ताहिक अहवाल (7 दिवस)',
    monthlyTab: 'मासिक अहवाल (4 आठवडे)',
    medTaken: 'घेतलेली औषधे',
    medSkipped: 'टाळलेली औषधे',
    mealYes: 'घेतलेले जेवण (होय)',
    mealNo: 'न घेतलेले जेवण (नाही)',
    adherenceLabel: 'पालन',
    weekPrefix: 'आठवडा',
    days: { Sun: 'रवि', Mon: 'सोम', Tue: 'मंगळ', Wed: 'बुध', Thu: 'गुरु', Fri: 'शुक्र', Sat: 'शनि' }
  },
  bn: {
    reportTitle: 'সাপ্তাহিক ও মাসিক স্বাস্থ্য প্রতিবেদন',
    weeklyTab: 'সাপ্তাহিক (৭ দিন)',
    monthlyTab: 'মাসিক (৪ সপ্তাহ)',
    medTaken: 'খাওয়া ওষুধ',
    medSkipped: 'বাদ দেওয়া ওষুধ',
    mealYes: 'খাওয়া খাবার (হ্যাঁ)',
    mealNo: 'না খাওয়া খাবার (না)',
    adherenceLabel: 'নিয়মানুবর্তিতা',
    weekPrefix: 'সপ্তাহ',
    days: { Sun: 'রবি', Mon: 'সোম', Tue: 'মঙ্গল', Wed: 'বুধ', Thu: 'বৃহঃ', Fri: 'শুক্র', Sat: 'শনি' }
  }
};

function getAdherenceStrings(lang) {
  return ADHERENCE_I18N[lang] || ADHERENCE_I18N.en;
}

function formatWhenToTake(r, lang) {
  const fi = r.food_instruction ? translateFoodInstruction(r.food_instruction, lang) : '';
  const meal = r.meal_context && r.meal_context !== 'none' ? translateMealName(r.meal_context, lang) : '';
  if (fi && meal) return `${fi} (${meal})`;
  if (fi) return fi;
  if (meal) return meal;
  return 'As scheduled';
}

function renderAdherenceChart(reportData, lang) {
  const canvas = document.getElementById('adherenceChartCanvas');
  if (!canvas || !window.Chart || !reportData) return;

  if (adherenceChartInstance) {
    adherenceChartInstance.destroy();
    adherenceChartInstance = null;
  }

  const str = getAdherenceStrings(lang);
  const buckets = reportData.buckets || [];
  const labels = buckets.map((b) =>
    reportData.period === 'monthly'
      ? `${str.weekPrefix} ${b.weekIndex}`
      : str.days[b.label] || b.label
  );

  const rootStyles = getComputedStyle(document.documentElement);
  const textColor = rootStyles.getPropertyValue('--text-secondary').trim() || '#64607D';
  const gridColor = rootStyles.getPropertyValue('--border-color').trim() || '#ECE9F6';

  adherenceChartInstance = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: str.medTaken,
          data: buckets.map((b) => b.medTaken),
          backgroundColor: '#10B981',
          borderRadius: 6,
          maxBarThickness: 18
        },
        {
          label: str.medSkipped,
          data: buckets.map((b) => b.medSkipped),
          backgroundColor: '#F43F5E',
          borderRadius: 6,
          maxBarThickness: 18
        },
        {
          label: str.mealYes,
          data: buckets.map((b) => b.mealYes),
          backgroundColor: '#3B82F6',
          borderRadius: 6,
          maxBarThickness: 18
        },
        {
          label: str.mealNo,
          data: buckets.map((b) => b.mealNo),
          backgroundColor: '#F59E0B',
          borderRadius: 6,
          maxBarThickness: 18
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: {
          ticks: { color: textColor, font: { weight: '600', size: 11 } },
          grid: { display: false }
        },
        y: {
          beginAtZero: true,
          ticks: { color: textColor, precision: 0, stepSize: 1 },
          grid: { color: gridColor }
        }
      },
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            color: textColor,
            boxWidth: 11,
            padding: 12,
            font: { size: 11, weight: '600' }
          }
        }
      }
    }
  });
}

async function renderRemindersPage() {
  const container = document.getElementById('pageContent');
  const { user, lang, preferences } = getState();
  const adrStr = getAdherenceStrings(lang);

  try {
    const [data, adherenceData] = await Promise.all([
      apiRequest('/api/reminders'),
      apiRequest(`/api/reminders/adherence?period=${encodeURIComponent(adherencePeriod)}`)
    ]);
    const reminders = data.reminders || [];
    const pushConfig = data.pushConfig || { webPushConfigured: false };
    const permStatus = getBrowserNotificationStatus();
    const totals = adherenceData?.totals || {
      totalMedicinesTaken: 0,
      totalMedicinesSkipped: 0,
      totalMealsYes: 0,
      totalMealsNo: 0,
      adherencePercent: 100
    };

    const totalTimings = reminders.length;
    const takenCount = reminders.filter((r) => r.status === 'Taken').length;
    const pendingCount = reminders.filter((r) => r.status === 'Scheduled' || r.status === 'Snoozed').length;
    const missedCount = reminders.filter((r) => r.status === 'Missed').length;
    const skippedCount = reminders.filter((r) => r.status === 'Skipped').length;

    setNotificationBadgeCount(pendingCount);

    const nextRem = reminders.find((r) => r.status === 'Scheduled' || r.status === 'Snoozed') || reminders[0];

    container.innerHTML = `
      <!-- Header Banner -->
      <section class="welcome-banner">
        <div>
          <h1>${t('navReminders', lang)}</h1>
          <p class="welcome-subtitle">Clean reminder timings paired with 1-minute multilingual voice-over &amp; vibration alarms.</p>
        </div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary" id="testFullScreenAlarmBtn">
            <i data-lucide="alarm-clock" style="width:16px;height:16px;"></i> Test 1-Min Voice Alarm
          </button>
          <button type="button" class="btn btn-soft" id="testMealAlarmBtn">
            <i data-lucide="utensils" style="width:16px;height:16px;"></i> Test Meal Alarm
          </button>
          <button type="button" class="btn btn-secondary" id="sendTestNotifBtn">
            <i data-lucide="send" style="width:15px;height:15px;"></i> ${t('sendTestNotification', lang)}
          </button>
        </div>
      </section>

      <!-- Top 4 Counters -->
      <section class="kpi-grid-4">
        <div class="kpi-card">
          <div class="kpi-icon-circle" style="background:var(--bg-badge);color:var(--primary);"><i data-lucide="clock-4"></i></div>
          <div>
            <div class="kpi-value">${totalTimings}</div>
            <div class="kpi-label">Tablet Timings</div>
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-icon-circle" style="background:var(--warning-soft);color:var(--warning);"><i data-lucide="hourglass"></i></div>
          <div>
            <div class="kpi-value">${pendingCount}</div>
            <div class="kpi-label">Pending</div>
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-icon-circle" style="background:var(--success-soft);color:var(--success);"><i data-lucide="check-circle-2"></i></div>
          <div>
            <div class="kpi-value">${takenCount}</div>
            <div class="kpi-label">Taken</div>
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-icon-circle" style="background:var(--danger-soft);color:var(--danger);"><i data-lucide="alert-circle"></i></div>
          <div>
            <div class="kpi-value">${missedCount}</div>
            <div class="kpi-label">Missed${skippedCount ? ` (${skippedCount} skipped)` : ''}</div>
          </div>
        </div>
      </section>

      <!-- 2-Column Layout -->
      <section class="split-asymmetric">
        <!-- Left: Decluttered Reminder Cards (Strictly Timing, Medicine Name & When to Take) -->
        <div class="card card-soft">
          <div class="card-header">
            <h3 class="card-title">
              <span class="section-icon-badge" style="background:var(--bg-surface);color:var(--primary);"><i data-lucide="clock"></i></span>
              <span>Today's &amp; Upcoming Reminder Cards</span>
            </h3>
            <a href="/medication.html" class="btn btn-pill btn-secondary" style="font-size:0.78rem;">Mark Taken in Schedule →</a>
          </div>
          <div class="dose-list">
            ${
              reminders.length
                ? reminders
                    .map(
                      (r) => `
                    <div class="inner-row-card" style="align-items:center;">
                      <div style="display:flex;align-items:center;gap:14px;min-width:0;flex:1;">
                        ${
                          r.image_url
                            ? `<img src="${escapeHtml(r.image_url)}" alt="${escapeHtml(r.medicine_name)}" style="width:48px;height:48px;border-radius:12px;object-fit:cover;border:1px solid var(--border-color);flex-shrink:0;" />`
                            : `<div class="section-icon-badge" style="width:44px;height:44px;border-radius:12px;background:var(--bg-badge);color:var(--primary);"><i data-lucide="pill"></i></div>`
                        }
                        <div style="min-width:0;flex:1;">
                          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                            <span class="time-pill">${escapeHtml(formatTime12(r.reminder_time))} IST</span>
                            <span class="dose-title-serif" style="font-size:1.02rem;">${escapeHtml(r.medicine_name || r.title)}</span>
                          </div>
                          <div class="dose-meta" style="margin-top:4px;">
                            <strong>When to Take:</strong> ${escapeHtml(formatWhenToTake(r, lang))}
                          </div>
                        </div>
                      </div>
                    </div>`
                    )
                    .join('')
                : `<div class="alert-box alert-info">${t('emptyReminders', lang)}</div>`
            }
          </div>
        </div>

        <!-- Right: Sound Settings + Weekly & Monthly Adherence Report Card -->
        <div class="stack-col">
          <div class="card">
            <div class="card-header">
              <h3 class="card-title">
                <span class="section-icon-badge" style="background:var(--bg-badge);color:var(--primary);"><i data-lucide="bell-ring"></i></span>
                <span>Voice-Over &amp; Ringtone Settings</span>
              </h3>
            </div>

            <div class="dose-list">
              <div class="inner-row-card">
                <div>
                  <div style="font-weight:700;font-size:0.88rem;">1-Minute Multilingual Voice-Over</div>
                  <div class="muted-text" style="font-size:0.78rem;">Speaks patient name, time &amp; tablet 3 times over 60s + vibrates mobile device</div>
                </div>
                <label class="toggle-switch">
                  <input type="checkbox" id="remVoiceOverToggle" ${preferences.voiceOverEnabled !== false ? 'checked' : ''} />
                  <span class="toggle-slider"></span>
                </label>
              </div>

              <div class="inner-row-card">
                <div>
                  <div style="font-weight:700;font-size:0.88rem;">Browser Notification &amp; Service Worker</div>
                  <div class="muted-text" style="font-size:0.78rem;">
                    Permission: <strong>${escapeHtml(permStatus)}</strong> • Push: ${pushConfig.webPushConfigured ? 'VAPID Active' : 'Local / In-App'}
                  </div>
                </div>
                <button type="button" class="btn btn-pill btn-secondary" id="enableBrowserNotifBtn">
                  ${permStatus === 'granted' ? 'Granted' : 'Enable'}
                </button>
              </div>

              <div class="form-group" style="margin-top:4px;">
                <label class="form-label" for="remSoundTone">Alarm Ringtone</label>
                <select id="remSoundTone" class="form-control">
                  <option value="gentle_chime" ${preferences.soundTone === 'gentle_chime' ? 'selected' : ''}>Gentle Lavender Chime (Default)</option>
                  <option value="soft_bell" ${preferences.soundTone === 'soft_bell' ? 'selected' : ''}>Soft Clinical Bell</option>
                  <option value="calm_pulse" ${preferences.soundTone === 'calm_pulse' ? 'selected' : ''}>Calm Pulse</option>
                </select>
              </div>

              <div class="inner-row-card">
                <div>
                  <div style="font-weight:700;font-size:0.88rem;">${t('soundAlerts', lang)}</div>
                  <div class="muted-text" style="font-size:0.78rem;">Play ringtone when 60-second voice alarm triggers</div>
                </div>
                <label class="toggle-switch">
                  <input type="checkbox" id="remSoundToggle" ${preferences.soundAlertsEnabled ? 'checked' : ''} />
                  <span class="toggle-slider"></span>
                </label>
              </div>

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:6px;">
                <button type="button" class="btn btn-soft" id="soundTest10sBtn">
                  <i data-lucide="volume-2" style="width:15px;height:15px;"></i> 10-Second Sound Test
                </button>
                <button type="button" class="btn btn-primary" id="previewBannerBtn">
                  <i data-lucide="smartphone" style="width:15px;height:15px;"></i> Preview Banner
                </button>
              </div>
            </div>
          </div>

          <!-- Weekly & Monthly Adherence Report Card (Replaces Notification & Dose History Log) -->
          <div class="card card-blush" id="adherenceReportCard">
            <div class="card-header">
              <h3 class="card-title">
                <span class="section-icon-badge" style="background:var(--bg-surface);color:var(--primary);"><i data-lucide="bar-chart-3"></i></span>
                <span>${escapeHtml(adrStr.reportTitle)}</span>
              </h3>
              <div style="display:flex;gap:6px;flex-wrap:wrap;" role="tablist" aria-label="Adherence Period">
                <button type="button" id="adherenceWeeklyBtn" class="btn btn-pill ${adherencePeriod === 'weekly' ? 'btn-primary' : 'btn-secondary'}" data-adherence-period="weekly">
                  ${escapeHtml(adrStr.weeklyTab)}
                </button>
                <button type="button" id="adherenceMonthlyBtn" class="btn btn-pill ${adherencePeriod === 'monthly' ? 'btn-primary' : 'btn-secondary'}" data-adherence-period="monthly">
                  ${escapeHtml(adrStr.monthlyTab)}
                </button>
              </div>
            </div>

            <div style="position:relative;height:250px;width:100%;margin-bottom:16px;">
              <canvas id="adherenceChartCanvas"></canvas>
            </div>

            <div class="grid-2" style="gap:10px;">
              <div class="inner-row-card" style="padding:12px 14px;">
                <div>
                  <div class="muted-text" style="font-size:0.75rem;font-weight:700;">${escapeHtml(adrStr.medTaken)}</div>
                  <div class="tabular-nums" style="font-size:1.12rem;font-weight:800;color:#10B981;">
                    ${totals.totalMedicinesTaken} <span style="font-size:0.78rem;font-weight:700;">(${totals.adherencePercent}% ${escapeHtml(adrStr.adherenceLabel)})</span>
                  </div>
                </div>
                <span class="badge badge-taken">✓</span>
              </div>

              <div class="inner-row-card" style="padding:12px 14px;">
                <div>
                  <div class="muted-text" style="font-size:0.75rem;font-weight:700;">${escapeHtml(adrStr.medSkipped)}</div>
                  <div class="tabular-nums" style="font-size:1.12rem;font-weight:800;color:#F43F5E;">${totals.totalMedicinesSkipped}</div>
                </div>
                <span class="badge badge-missed">!</span>
              </div>

              <div class="inner-row-card" style="padding:12px 14px;">
                <div>
                  <div class="muted-text" style="font-size:0.75rem;font-weight:700;">${escapeHtml(adrStr.mealYes)}</div>
                  <div class="tabular-nums" style="font-size:1.12rem;font-weight:800;color:#3B82F6;">${totals.totalMealsYes}</div>
                </div>
                <span class="badge badge-neutral">✓</span>
              </div>

              <div class="inner-row-card" style="padding:12px 14px;">
                <div>
                  <div class="muted-text" style="font-size:0.75rem;font-weight:700;">${escapeHtml(adrStr.mealNo)}</div>
                  <div class="tabular-nums" style="font-size:1.12rem;font-weight:800;color:#F59E0B;">${totals.totalMealsNo}</div>
                </div>
                <span class="badge badge-pending">✕</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;

    renderIcons();
    renderAdherenceChart(adherenceData, lang);

    container.querySelectorAll('[data-adherence-period]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextPeriod = btn.getAttribute('data-adherence-period');
        if (nextPeriod && nextPeriod !== adherencePeriod) {
          adherencePeriod = nextPeriod;
          await renderRemindersPage();
        }
      });
    });

    container.querySelector('#enableBrowserNotifBtn')?.addEventListener('click', async () => {
      const result = await requestBrowserNotificationPermission();
      showToast(`Notification permission: ${result}`);
      await renderRemindersPage();
    });

    container.querySelector('#soundTest10sBtn')?.addEventListener('click', (e) => {
      const btn = e.currentTarget;
      if (activeSoundTestHandle) {
        activeSoundTestHandle.stop();
        activeSoundTestHandle = null;
        btn.innerHTML = `<i data-lucide="volume-2" style="width:15px;height:15px;"></i> 10-Second Sound Test`;
        renderIcons();
        return;
      }
      const tone = document.getElementById('remSoundTone')?.value || preferences.soundTone;
      activeSoundTestHandle = playAlarmRingtone(tone, preferences.alarmVolume ?? 80, 10000);
      btn.textContent = '⏹ Stop Sound Test';
      setTimeout(() => {
        activeSoundTestHandle = null;
        if (document.body.contains(btn)) {
          btn.innerHTML = `<i data-lucide="volume-2" style="width:15px;height:15px;"></i> 10-Second Sound Test`;
          renderIcons();
        }
      }, 10200);
    });

    container.querySelector('#testFullScreenAlarmBtn')?.addEventListener('click', () => {
      const target = nextRem || {
        id: null,
        medicine_name: 'Atorvastatin',
        strength: '10 mg',
        dosage: '1 tablet',
        food_instruction: 'After Food',
        reminder_time: '21:30:00',
        image_url: null
      };
      showMedicationAlarmOverlay(
        {
          id: target.id,
          medicineName: target.medicine_name || target.title,
          strength: target.strength || '',
          dosage: target.dosage || '1 tablet',
          foodInstruction: target.food_instruction || 'After Food',
          scheduledTime: String(target.reminder_time || '21:30').slice(0, 5),
          imageUrl: target.image_url || null,
          isTest: true
        },
        {
          user,
          preferences,
          lang,
          showToast,
          onActionCompleted: renderRemindersPage
        }
      );
    });

    container.querySelector('#testMealAlarmBtn')?.addEventListener('click', () => {
      showMealAlarmOverlay(
        { mealType: 'lunch', scheduledTime: preferences.mealTimes?.lunch || '13:00', isTest: true },
        {
          preferences,
          lang,
          showToast,
          onActionCompleted: renderRemindersPage
        }
      );
    });

    container.querySelector('#previewBannerBtn')?.addEventListener('click', () => {
      const target = nextRem || {
        medicine_name: 'Metformin 500 mg',
        dosage: '1 tablet',
        reminder_time: '20:30:00',
        meal_context: 'dinner'
      };
      showPushBanner({
        reminderId: target.id || null,
        scheduleId: target.schedule_id || null,
        medicineName: target.medicine_name || target.title,
        dosage: target.dosage || '1 tablet',
        scheduledTime: String(target.reminder_time || '20:30').slice(0, 5),
        mealContext: target.meal_context || 'dinner',
        lang,
        soundEnabled: preferences.soundAlertsEnabled,
        soundTone: preferences.soundTone,
        alarmVolume: preferences.alarmVolume ?? 80,
        onActionCompleted: async () => {
          showToast('Updated from notification banner.');
          await renderRemindersPage();
        }
      });
    });

    container.querySelector('#sendTestNotifBtn')?.addEventListener('click', async () => {
      try {
        const target = nextRem || { medicine_name: 'Metformin 500 mg', dosage: '1 tablet', reminder_time: '20:30:00', meal_context: 'dinner' };
        const res = await apiRequest('/api/notifications/test', {
          method: 'POST',
          body: {
            medicineName: target.medicine_name || target.title,
            dosage: target.dosage || '1 tablet',
            scheduledTime: String(target.reminder_time || '20:30').slice(0, 5),
            mealContext: target.meal_context || 'dinner'
          }
        });

        triggerLocalBrowserNotification(
          res.bannerPayload.title,
          `${res.bannerPayload.medicineName} (${res.bannerPayload.dosage}) at ${res.bannerPayload.scheduledTime}`
        );

        showPushBanner({
          ...res.bannerPayload,
          lang,
          soundEnabled: preferences.soundAlertsEnabled,
          soundTone: preferences.soundTone,
          alarmVolume: preferences.alarmVolume ?? 80,
          onActionCompleted: renderRemindersPage
        });

        showToast(res.message);
        await renderRemindersPage();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    const saveAlertPrefs = async () => {
      const soundAlertsEnabled = document.getElementById('remSoundToggle').checked;
      const voiceOverEnabled = document.getElementById('remVoiceOverToggle').checked;
      const soundTone = document.getElementById('remSoundTone').value;
      try {
        await apiRequest('/api/settings', {
          method: 'PUT',
          body: { soundAlertsEnabled, voiceOverEnabled, soundTone },
          includePatientQuery: false
        });
        preferences.soundAlertsEnabled = soundAlertsEnabled;
        preferences.voiceOverEnabled = voiceOverEnabled;
        preferences.soundTone = soundTone;
        showToast('Voice-over & sound alert settings saved.');
      } catch (err) {
        showToast(err.message, 'error');
      }
    };

    container.querySelector('#remSoundToggle')?.addEventListener('change', saveAlertPrefs);
    container.querySelector('#remVoiceOverToggle')?.addEventListener('change', saveAlertPrefs);
    container.querySelector('#remSoundTone')?.addEventListener('change', saveAlertPrefs);
  } catch (err) {
    container.innerHTML = `<div class="alert-box alert-danger">${escapeHtml(err.message)}</div>`;
  }
}

initAppShell('reminders', renderRemindersPage);
