// MediTrack Care – Focused Dashboard (1 Current Due Dose + Skipped Medicines Take Later + Full-Day Donut + Period-Filtered Reminders)

import { apiRequest } from './api.js';
import { escapeHtml, getState, initAppShell, renderIcons, setNotificationBadgeCount, showToast } from './app.js';
import { syncISTClockNow } from './clock.js';
import { formatTime12, getISTNowParts, normalizeToHHMM } from './time-utils.js';
import {
  getLocalizedGreeting,
  getTimeOfDayPeriodKey,
  t,
  translateFoodInstruction,
  translateMealName,
  translateStatus
} from './translations.js';

let doseChartInstance = null;
let periodWatchIntervalId = null;
let renderedPeriodKey = null;

const PERIOD_CONFIG = {
  morning: {
    label: 'Morning Schedule (05:00 AM – 11:59 AM)',
    emptyMsg: 'All doses for this window completed.',
    emptyUpcomingMsg: 'No morning reminders remaining in this window.',
    mealType: 'breakfast',
    mealPhoto: '/assets/images/meal-breakfast.jpg',
    mealCaption: 'Morning Tiffin & Breakfast Check-In'
  },
  afternoon: {
    label: 'Afternoon Schedule (12:00 PM – 04:59 PM)',
    emptyMsg: 'All doses for this window completed.',
    emptyUpcomingMsg: 'No afternoon reminders remaining in this window.',
    mealType: 'lunch',
    mealPhoto: '/assets/images/meal-lunch.jpg',
    mealCaption: 'Balanced Home Lunch Check-In'
  },
  evening: {
    label: 'Evening Schedule (05:00 PM – 07:59 PM)',
    emptyMsg: 'All doses for this window completed.',
    emptyUpcomingMsg: 'No evening reminders remaining in this window.',
    mealType: 'snacks',
    mealPhoto: '/assets/images/meal-snacks.jpg',
    mealCaption: 'Healthy Evening Snacks Check-In'
  },
  night: {
    label: 'Night Schedule (08:00 PM – 04:59 AM)',
    emptyMsg: 'All doses for this window completed.',
    emptyUpcomingMsg: 'No night reminders remaining in this window.',
    mealType: 'dinner',
    mealPhoto: '/assets/images/meal-dinner.jpg',
    mealCaption: 'Light Dinner Check-In'
  }
};

function getDoseHour24(dose) {
  const hhmm = normalizeToHHMM(dose.scheduled_time || dose.reminder_time);
  if (!hhmm) return null;
  return Number(hhmm.split(':')[0]);
}

function doesDoseMatchPeriod(dose, periodKey) {
  const hr = getDoseHour24(dose);
  if (hr === null) return false;
  if (periodKey === 'morning') return hr >= 5 && hr < 12;
  if (periodKey === 'afternoon') return hr >= 12 && hr < 17;
  if (periodKey === 'evening') return hr >= 17 && hr < 20;
  return hr >= 20 || hr < 5;
}

function formatWhenToTake(item, lang = 'en') {
  const fi = item.food_instruction ? translateFoodInstruction(item.food_instruction, lang) : '';
  const mealCtx = item.meal_context && item.meal_context !== 'none' ? translateMealName(item.meal_context, lang) : '';
  if (fi && mealCtx) return `${fi} (${mealCtx})`;
  if (fi) return fi;
  if (mealCtx) return mealCtx;
  return 'As prescribed';
}

function getStatusBadgeClass(status) {
  if (status === 'Taken' || status === 'Yes') return 'badge-taken';
  if (status === 'Snoozed' || status === 'Pending' || status === 'Scheduled') return 'badge-pending';
  if (status === 'Skipped') return 'badge-skipped';
  if (status === 'Missed' || status === 'No') return 'badge-missed';
  return 'badge-pending';
}

function renderDoseChart(summary) {
  const canvas = document.getElementById('doseStatusChart');
  if (!canvas || !window.Chart) return;

  if (doseChartInstance) {
    doseChartInstance.destroy();
  }

  const taken = summary.takenDoses || 0;
  const pending = summary.pendingDoses || 0;
  const skipped = summary.skippedDoses ?? summary.missedOrSkippedDoses ?? 0;
  const isEmpty = taken + pending + skipped === 0;

  doseChartInstance = new window.Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: ['Taken', 'Pending', 'Skipped'],
      datasets: [
        {
          data: isEmpty ? [0, 1, 0] : [taken, pending, skipped],
          backgroundColor: isEmpty ? ['#ECE9F6'] : ['#10B981', '#F59E0B', '#6366F1'],
          borderWidth: 0,
          hoverOffset: 4
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '72%',
      plugins: { legend: { display: false } }
    }
  });
}

async function renderDashboard() {
  const container = document.getElementById('pageContent');
  const { lang } = getState();
  if (periodWatchIntervalId) {
    clearInterval(periodWatchIntervalId);
    periodWatchIntervalId = null;
  }

  try {
    const data = await apiRequest('/api/dashboard');
    const summary = data.summary || {
      scheduledDoses: 0,
      takenDoses: 0,
      pendingDoses: 0,
      missedDoses: 0,
      skippedDoses: 0
    };

    const allUpcoming = data.upcomingReminders || [];
    setNotificationBadgeCount(allUpcoming.length);

    const ist = getISTNowParts();
    const periodKey = getTimeOfDayPeriodKey(ist.hourNum);
    renderedPeriodKey = periodKey;
    const periodCfg = PERIOD_CONFIG[periodKey];
    const greeting = getLocalizedGreeting(periodKey, lang);
    const firstName = String(data.patient.fullName || '').split(/\s+/)[0] || data.patient.fullName;

    const missedCount = summary.missedDoses ?? 0;
    const skippedCount = summary.skippedDoses ?? 0;
    const allTodayDoses = data.todaysDoses || [];

    // 1. ONLY ONE Current Due Dose for the active time-of-day window (Pending or Snoozed)
    const activePeriodPending = allTodayDoses
      .filter((d) => doesDoseMatchPeriod(d, periodKey) && (d.status === 'Pending' || d.status === 'Snoozed'))
      .sort((a, b) => String(a.scheduled_time).localeCompare(String(b.scheduled_time)));

    const currentDose = activePeriodPending[0] || null;
    const doseLookup = new Map(allTodayDoses.map((d) => [String(d.id), d]));

    const currentDueHtml = currentDose
      ? `
        <div class="inner-row-card" style="flex-direction:column;align-items:stretch;gap:14px;border-color:var(--border-strong);padding:18px;">
          <div style="display:flex;align-items:center;gap:14px;">
            ${
              currentDose.image_url
                ? `<img src="${escapeHtml(currentDose.image_url)}" alt="${escapeHtml(currentDose.medicine_name)}" style="width:62px;height:62px;border-radius:14px;object-fit:cover;border:1px solid var(--border-color);flex-shrink:0;" />`
                : `<div class="section-icon-badge" style="width:54px;height:54px;border-radius:14px;background:var(--bg-badge);color:var(--primary);"><i data-lucide="pill" style="width:26px;height:26px;"></i></div>`
            }
            <div style="min-width:0;flex:1;">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
                <span class="time-pill">${escapeHtml(formatTime12(currentDose.scheduled_time))} IST</span>
                <span class="badge badge-pending">◷ ${escapeHtml(translateStatus(currentDose.status, lang))}</span>
              </div>
              <div class="dose-title-serif" style="font-size:1.12rem;">
                ${escapeHtml(currentDose.medicine_name)} ${currentDose.strength ? `<span class="muted-text" style="font-size:0.9rem;">${escapeHtml(currentDose.strength)}</span>` : ''}
              </div>
              <div class="dose-meta" style="margin-top:4px;">
                <span>${escapeHtml(currentDose.dosage)}</span>
                <span>•</span>
                <span>${escapeHtml(translateFoodInstruction(currentDose.food_instruction, lang))}</span>
              </div>
            </div>
          </div>
          <div class="due-dose-actions">
            <button type="button" class="btn btn-success" data-dose-id="${currentDose.id}" data-action="taken">
              ✓ ${t('btnTaken', lang)}
            </button>
            <button type="button" class="btn btn-secondary" data-dose-id="${currentDose.id}" data-action="snooze">
              ${t('btnSnooze', lang)} 10m
            </button>
            <button type="button" class="btn btn-secondary" data-dose-id="${currentDose.id}" data-action="skip">
              ${t('btnSkip', lang)}
            </button>
          </div>
        </div>`
      : `
        <div class="alert-box alert-success" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
          <span>✓ ${escapeHtml(periodCfg.emptyMsg)}</span>
          <a href="/medication.html" style="font-weight:700;">Full schedule →</a>
        </div>`;

    // 2. Separate "Skipped Medicines (Take Later)" Card
    const skippedDoses = allTodayDoses.filter((d) => d.status === 'Skipped');
    const skippedListHtml = skippedDoses.length
      ? skippedDoses
          .map(
            (dose) => `
          <div class="inner-row-card" style="gap:10px;">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
              ${
                dose.image_url
                  ? `<img src="${escapeHtml(dose.image_url)}" alt="${escapeHtml(dose.medicine_name)}" style="width:40px;height:40px;border-radius:10px;object-fit:cover;border:1px solid var(--border-color);flex-shrink:0;" />`
                  : `<div class="section-icon-badge" style="background:var(--warning-soft);color:var(--warning);"><i data-lucide="clock-alert"></i></div>`
              }
              <div style="min-width:0;flex:1;">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <span class="time-pill">${escapeHtml(formatTime12(dose.scheduled_time))}</span>
                  <span class="dose-title-serif">${escapeHtml(dose.medicine_name)}</span>
                  ${dose.strength ? `<span class="muted-text">${escapeHtml(dose.strength)}</span>` : ''}
                </div>
                <div class="dose-meta">
                  <span>${escapeHtml(translateFoodInstruction(dose.food_instruction, lang))}</span>
                  <span>•</span>
                  <span>Auto-reminds in 10m</span>
                </div>
              </div>
            </div>
            <button type="button" class="btn btn-pill btn-success" data-dose-id="${dose.id}" data-action="taken">
              ✓ Mark Taken Now
            </button>
          </div>`
          )
          .join('')
      : `<div class="muted-text" style="font-size:0.84rem;padding:4px 0;">No skipped medicines waiting to be taken.</div>`;

    // 3. Time-Filtered Upcoming Reminders Card (ONLY Timing, Medicine Name, When to Take)
    const filteredUpcoming = allUpcoming.filter((r) => doesDoseMatchPeriod(r, periodKey));
    const upcomingCleanHtml = filteredUpcoming.length
      ? filteredUpcoming
          .slice(0, 4)
          .map(
            (r) => `
          <div class="inner-row-card" style="align-items:center;">
            <div style="display:flex;align-items:center;gap:12px;min-width:0;flex:1;">
              ${
                r.image_url
                  ? `<img src="${escapeHtml(r.image_url)}" alt="${escapeHtml(r.medicine_name)}" style="width:44px;height:44px;border-radius:10px;object-fit:cover;border:1px solid var(--border-color);flex-shrink:0;" />`
                  : `<div class="section-icon-badge" style="background:var(--bg-badge);color:var(--primary);"><i data-lucide="pill"></i></div>`
              }
              <div style="min-width:0;flex:1;">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <span class="time-pill">${escapeHtml(formatTime12(r.reminder_time))} IST</span>
                </div>
                <div class="dose-title-serif" style="margin-top:4px;">${escapeHtml(r.medicine_name || r.title)}</div>
                <div class="dose-meta">${escapeHtml(formatWhenToTake(r, lang))}</div>
              </div>
            </div>
          </div>`
          )
          .join('')
      : `<div class="alert-box alert-info">${escapeHtml(periodCfg.emptyUpcomingMsg)}</div>`;

    // Current Period Meal Check-In
    const activeMeal = (data.todaysMeals || []).find((m) => m.meal_type === periodCfg.mealType) || {
      meal_type: periodCfg.mealType,
      status: 'Pending'
    };
    const mealTimes = getState().preferences?.mealTimes || { breakfast: '08:00', lunch: '13:00', snacks: '17:00', dinner: '20:00' };
    const activeMealTime12 = formatTime12(mealTimes[activeMeal.meal_type] || '');

    container.innerHTML = `
      <!-- Top Row: Full-Width Welcome Banner (Inclusive for Busy Adults & Seniors) -->
      <section class="welcome-banner">
        <div>
          <div class="welcome-pill tabular-nums" id="liveClockMeta">
            <i data-lucide="calendar" style="width:14px;height:14px;"></i>
            <span id="liveClockMetaDate">${escapeHtml(ist.displayDate)}</span>
            <span>•</span>
            <span id="liveClockMetaTime">${escapeHtml(ist.displayTime12)}</span>
          </div>
          <h1>${escapeHtml(greeting)}, ${escapeHtml(firstName)}</h1>
          <p class="welcome-subtitle">
            Built for busy schedules, workdays, and seniors — ${escapeHtml(periodCfg.label)} • ${summary.takenDoses} taken • ${summary.pendingDoses} pending • ${skippedCount} skipped.
          </p>
        </div>
        <div class="welcome-emblem" aria-hidden="true">
          <i data-lucide="heart-pulse" style="width:30px;height:30px;"></i>
        </div>
      </section>

      <!-- Main 3-Column Balanced Grid -->
      <section class="dashboard-3col">
        <!-- Column 1: Current Due Dose (1 card at a time) + Skipped Medicines (Take Later) -->
        <div class="stack-col">
          <div class="card card-soft" id="dashCurrentDueCard">
            <div class="card-header">
              <h3 class="card-title">
                <span class="section-icon-badge" style="background:var(--bg-surface);color:var(--primary);">
                  <i data-lucide="pill"></i>
                </span>
                <span>Current Due Dose</span>
              </h3>
              <a href="/medication.html" style="font-size:0.82rem;font-weight:700;">Full schedule →</a>
            </div>
            <div class="dose-list">${currentDueHtml}</div>
          </div>

          <div class="card ${skippedDoses.length === 0 ? 'skipped-card-empty' : ''}" id="skippedMedicinesCard">
            <div class="card-header">
              <h3 class="card-title">
                <span class="section-icon-badge" style="background:var(--warning-soft);color:var(--warning);">
                  <i data-lucide="rotate-ccw"></i>
                </span>
                <span>Skipped Medicines (Take Later)</span>
              </h3>
              <span class="badge ${skippedDoses.length ? 'badge-skipped' : 'badge-neutral'}">${skippedDoses.length}</span>
            </div>
            <div class="dose-list">${skippedListHtml}</div>
          </div>
        </div>

        <!-- Column 2: Full-Day Dose Status (Chart + Counts) + Family & Doctor Chat -->
        <div class="stack-col">
          <div class="card card-blush" id="dashStatusCard">
            <div class="card-header">
              <h3 class="card-title">
                <span class="section-icon-badge" style="background:var(--bg-surface);color:var(--accent);">
                  <i data-lucide="pie-chart"></i>
                </span>
                <span>Full-Day ${t('doseStatus', lang)}</span>
              </h3>
              <span class="badge badge-neutral">${summary.scheduledDoses} Scheduled</span>
            </div>

            <div class="donut-with-counts">
              <div class="chart-box" style="width:165px;height:165px;">
                <canvas id="doseStatusChart"></canvas>
                <div class="donut-center-overlay">
                  <div class="donut-center-fraction">${summary.takenDoses}/${summary.scheduledDoses}</div>
                  <div class="muted-text" style="font-size:0.74rem;">${t('statusTaken', lang).toLowerCase()}</div>
                </div>
              </div>

              <div class="donut-counts-stack">
                <div class="donut-count-tile">
                  <span style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:0.86rem;">
                    <span class="legend-dot" style="background:#10B981;"></span>Taken Count
                  </span>
                  <span class="donut-count-num" style="color:var(--success);">${summary.takenDoses}</span>
                </div>
                <div class="donut-count-tile">
                  <span style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:0.86rem;">
                    <span class="legend-dot" style="background:#F59E0B;"></span>Pending Count
                  </span>
                  <span class="donut-count-num" style="color:var(--warning);">${summary.pendingDoses}</span>
                </div>
                <div class="donut-count-tile">
                  <span style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:0.86rem;">
                    <span class="legend-dot" style="background:#6366F1;"></span>Skipped Count
                  </span>
                  <span class="donut-count-num" style="color:var(--primary);">${skippedCount}</span>
                </div>
                ${
                  missedCount > 0
                    ? `<div class="donut-count-tile">
                        <span style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:0.86rem;">
                          <span class="legend-dot" style="background:#EF4444;"></span>Missed Count
                        </span>
                        <span class="donut-count-num" style="color:var(--danger);">${missedCount}</span>
                      </div>`
                    : ''
                }
              </div>
            </div>
          </div>

          <div class="card card-soft" id="dashChatCard" style="justify-content:space-between;">
            <div>
              <div class="card-header">
                <h3 class="card-title">
                  <span class="section-icon-badge" style="background:var(--bg-surface);color:var(--primary);">
                    <i data-lucide="messages-square"></i>
                  </span>
                  <span>Family &amp; Doctor Chat</span>
                </h3>
              </div>
              <p class="muted-text" style="margin-bottom:14px;">Stay effortlessly connected between work meetings or family care — message, send voice notes, or share checkup reports privately.</p>
            </div>
            <a href="/family-chat.html" class="btn btn-primary" style="width:100%;">Open Private Chat →</a>
          </div>
        </div>

        <!-- Column 3: Period-Filtered Upcoming Reminders + Active Meal Check-In -->
        <div class="stack-col">
          <div class="card card-ice" id="dashUpcomingCard">
            <div class="card-header">
              <h3 class="card-title">
                <span class="section-icon-badge" style="background:var(--bg-surface);color:var(--info);">
                  <i data-lucide="bell-ring"></i>
                </span>
                <span>Upcoming Reminders</span>
              </h3>
              <a href="/reminders.html" class="btn btn-pill btn-secondary" style="font-size:0.76rem;">All →</a>
            </div>
            <div class="dose-list">${upcomingCleanHtml}</div>
          </div>

          <div class="card card-blush" id="dashMealCard">
            <div class="card-header">
              <h3 class="card-title">
                <span class="section-icon-badge" style="background:var(--bg-surface);color:var(--accent);">
                  <i data-lucide="utensils"></i>
                </span>
                <span>${escapeHtml(translateMealName(activeMeal.meal_type, lang))} Check-In</span>
              </h3>
              <a href="/nutrition.html" class="btn btn-pill btn-secondary" style="font-size:0.76rem;">All 4 →</a>
            </div>
            <div class="dash-meal-featured">
              <img src="${escapeHtml(periodCfg.mealPhoto)}" alt="${escapeHtml(translateMealName(activeMeal.meal_type, lang))}" class="dash-meal-photo" />
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                <div>
                  <strong style="font-size:1rem;">${escapeHtml(translateMealName(activeMeal.meal_type, lang))}</strong>
                  ${activeMealTime12 ? `<span class="muted-text" style="font-size:0.8rem;margin-left:6px;">(${escapeHtml(activeMealTime12)} IST)</span>` : ''}
                  <div class="muted-text" style="font-size:0.8rem;">${escapeHtml(periodCfg.mealCaption)}</div>
                </div>
                <span class="badge ${getStatusBadgeClass(activeMeal.status)}">${escapeHtml(translateStatus(activeMeal.status, lang))}</span>
              </div>
              <div style="display:flex;gap:10px;">
                <button type="button" class="btn ${activeMeal.status === 'Yes' ? 'btn-success active' : 'btn-secondary'}" style="flex:1;" data-meal-type="${activeMeal.meal_type}" data-meal-status="Yes">
                  ✓ ${t('btnYes', lang)}, I ate
                </button>
                <button type="button" class="btn ${activeMeal.status === 'No' ? 'btn-danger active' : 'btn-secondary'}" style="flex:1;" data-meal-type="${activeMeal.meal_type}" data-meal-status="No">
                  ✕ ${t('btnNo', lang)}, not yet
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;

    renderIcons();
    renderDoseChart(summary);
    syncISTClockNow();

    periodWatchIntervalId = setInterval(() => {
      const nextKey = getTimeOfDayPeriodKey(getISTNowParts().hourNum);
      if (renderedPeriodKey && nextKey !== renderedPeriodKey) {
        renderDashboard();
      }
    }, 30000);

    container.querySelectorAll('[data-dose-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-dose-id');
        const action = btn.getAttribute('data-action');
        const doseObj = doseLookup.get(String(id));
        try {
          await apiRequest(`/api/medication-logs/${id}`, {
            method: 'PUT',
            body: { action, snoozeMinutes: 10 }
          });

          if (action === 'skip' && doseObj) {
            window.dispatchEvent(
              new CustomEvent('meditrack:dose-skipped', {
                detail: {
                  logId: doseObj.id,
                  scheduleId: doseObj.schedule_id,
                  medicineName: doseObj.medicine_name,
                  strength: doseObj.strength || '',
                  dosage: doseObj.dosage || '1 tablet',
                  foodInstruction: doseObj.food_instruction || 'After Food',
                  scheduledTime: String(doseObj.scheduled_time || '').slice(0, 5),
                  imageUrl: doseObj.image_url || null
                }
              })
            );
            showToast(`${doseObj.medicine_name} skipped — automatic 10-minute reminder set.`);
          } else if (action === 'taken' && doseObj) {
            window.dispatchEvent(
              new CustomEvent('meditrack:dose-taken', {
                detail: { logId: doseObj.id, scheduleId: doseObj.schedule_id }
              })
            );
            showToast(`${doseObj.medicine_name} marked as Taken.`);
          } else {
            showToast(`Dose updated: ${action}`);
          }

          window.dispatchEvent(new CustomEvent('meditrack:schedules-updated'));
          await renderDashboard();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-meal-type]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const mealType = btn.getAttribute('data-meal-type');
        const status = btn.getAttribute('data-meal-status');
        try {
          await apiRequest('/api/meals/checkin', {
            method: 'POST',
            body: { mealType, status }
          });
          showToast(`${translateMealName(mealType, lang)}: ${translateStatus(status, lang)}`);
          await renderDashboard();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  } catch (err) {
    container.innerHTML = `<div class="alert-box alert-danger">${escapeHtml(err.message)}</div>`;
  }
}

initAppShell('dashboard', renderDashboard);
