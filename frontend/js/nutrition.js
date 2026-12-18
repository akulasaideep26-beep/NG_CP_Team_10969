// MediTrack Care – Food & Nutrition (Real Meal Photos + Reference Images on Every Food & Exercise Card)

import { apiRequest } from './api.js';
import { escapeHtml, getState, initAppShell, renderIcons, showToast } from './app.js';
import { t, translateMealName, translateStatus } from './translations.js';

let selectedProfileKey = 'active';

const MEAL_IMAGES = {
  breakfast: '/assets/images/meal-breakfast.jpg',
  lunch: '/assets/images/meal-lunch.jpg',
  snacks: '/assets/images/meal-snacks.jpg',
  dinner: '/assets/images/meal-dinner.jpg'
};

function statusBadge(status) {
  if (status === 'Yes') return 'badge-yes';
  if (status === 'No') return 'badge-no';
  return 'badge-pending';
}

async function renderNutritionPage() {
  const container = document.getElementById('pageContent');
  const { lang } = getState();

  try {
    const [mealsData, waterData, foodData, exerciseData] = await Promise.all([
      apiRequest('/api/meals'),
      apiRequest('/api/water'),
      apiRequest(`/api/suggestions/food?profile=${encodeURIComponent(selectedProfileKey)}`),
      apiRequest(`/api/suggestions/exercise?profile=${encodeURIComponent(selectedProfileKey)}`)
    ]);

    const todayMeals = mealsData.todayMeals || [];
    const history = mealsData.sevenDayHistory || [];
    const glasses = waterData.glassesCount ?? 0;
    const ctx = foodData.context;

    const mealCardsHtml = todayMeals
      .map(
        (m) => `
      <div class="meal-card">
        <img src="${escapeHtml(MEAL_IMAGES[m.meal_type] || '/assets/images/meal-lunch.jpg')}" alt="${escapeHtml(translateMealName(m.meal_type, lang))}" class="meal-card-photo" />
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <strong style="font-size:0.98rem;">${escapeHtml(translateMealName(m.meal_type, lang))}</strong>
          <span class="badge ${statusBadge(m.status)}">${m.status === 'Pending' ? 'Not Marked' : escapeHtml(translateStatus(m.status, lang))}</span>
        </div>
        <div class="muted-text" style="font-size:0.78rem;">${t('mealPromptAsk', lang)}</div>
        <div class="meal-btn-group">
          <button type="button" class="btn btn-sm ${m.status === 'Yes' ? 'btn-success active' : 'btn-secondary'}" data-meal-type="${m.meal_type}" data-meal-status="Yes">
            ✓ ${t('btnYes', lang)}
          </button>
          <button type="button" class="btn btn-sm ${m.status === 'No' ? 'btn-danger active' : 'btn-secondary'}" data-meal-type="${m.meal_type}" data-meal-status="No">
            ✕ ${t('btnNo', lang)}
          </button>
        </div>
      </div>`
      )
      .join('');

    const historyRowsHtml = history
      .map(
        (row) => `
      <tr>
        <td><strong>${escapeHtml(row.date)}</strong></td>
        <td><span class="badge ${statusBadge(row.breakfast)}">${escapeHtml(translateStatus(row.breakfast, lang))}</span></td>
        <td><span class="badge ${statusBadge(row.lunch)}">${escapeHtml(translateStatus(row.lunch, lang))}</span></td>
        <td><span class="badge ${statusBadge(row.snacks)}">${escapeHtml(translateStatus(row.snacks, lang))}</span></td>
        <td><span class="badge ${statusBadge(row.dinner)}">${escapeHtml(translateStatus(row.dinner, lang))}</span></td>
      </tr>`
      )
      .join('');

    const profileTabsHtml = (foodData.availableProfiles || [])
      .map(
        (p) => `
      <button type="button" class="btn btn-pill ${p.key === selectedProfileKey ? 'btn-primary' : 'btn-secondary'}" data-profile-key="${escapeHtml(p.key)}">
        ${escapeHtml(p.label)}
      </button>`
      )
      .join('');

    const medTagsHtml = (ctx.medicines || []).length
      ? ctx.medicines.map((m) => `<span class="badge badge-neutral">${escapeHtml(m)}</span>`).join('')
      : `<span class="muted-text">No active medicines</span>`;

    const foodCardsHtml = (foodData.suggestions || [])
      .map(
        (f) => `
      <div class="card" style="display:flex;flex-direction:column;gap:10px;">
        <img src="${escapeHtml(f.imageUrl || '/assets/images/food-moong-roti.jpg')}" alt="${escapeHtml(f.foodName)}" class="suggestion-thumb" />
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <span class="badge badge-neutral">Nutrition</span>
          <span class="badge badge-taken">${escapeHtml(f.trustedSource.split('/')[0].trim())}</span>
        </div>
        <h4 style="font-size:0.98rem;margin:0;">${escapeHtml(f.foodName)}</h4>
        <div style="padding:10px;border-radius:10px;background:var(--bg-surface-soft);font-size:0.82rem;">
          <strong>Uses &amp; Benefits:</strong> ${escapeHtml(f.whySuggested)} ${escapeHtml(f.generalBenefits)}
        </div>
        <div style="padding:10px;border-radius:10px;background:var(--warning-soft);color:var(--warning);font-size:0.8rem;">
          <strong>Precaution:</strong> ${escapeHtml(f.relevantPrecautions)}
        </div>
      </div>`
      )
      .join('');

    const exerciseCardsHtml = (exerciseData.suggestions || [])
      .map(
        (ex) => `
      <div class="card" style="display:flex;flex-direction:column;gap:10px;">
        <img src="${escapeHtml(ex.imageUrl || '/assets/images/exercise-gentle-wellness.jpg')}" alt="${escapeHtml(ex.exerciseName)}" class="suggestion-thumb" />
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <span class="badge badge-neutral">Gentle Activity</span>
          <span class="badge badge-taken">${escapeHtml(ex.mobilityCompatibility.replace(/_/g, ' '))}</span>
        </div>
        <h4 style="font-size:0.98rem;margin:0;">${escapeHtml(ex.exerciseName)}</h4>
        <div style="padding:10px;border-radius:10px;background:var(--bg-surface-ice);font-size:0.82rem;">
          <strong>How &amp; Benefits:</strong> ${escapeHtml(ex.simpleExplanation)} ${escapeHtml(ex.generalBenefits)}
        </div>
        <div style="padding:10px;border-radius:10px;background:var(--warning-soft);color:var(--warning);font-size:0.8rem;">
          <strong>Safety:</strong> ${escapeHtml(ex.safetyPrecautions)}
        </div>
      </div>`
      )
      .join('');

    container.innerHTML = `
      <!-- Header Banner -->
      <section class="welcome-banner">
        <div>
          <h1>${t('navNutrition', lang)}</h1>
          <p class="welcome-subtitle">Tap Yes or No on visual meal cards and explore food &amp; exercise guides tailored to your prescription.</p>
        </div>
        <span class="badge badge-taken">✓ Synced with tablet alerts</span>
      </section>

      <!-- Today's Meal Check-In (4-Across Row with Real Meal Photographs) -->
      <section class="card card-blush">
        <div class="card-header">
          <h3 class="card-title">
            <span class="section-icon-badge" style="background:var(--bg-surface);color:var(--accent);"><i data-lucide="utensils"></i></span>
            <span>Today's Meal Check-In (Did you eat?)</span>
          </h3>
        </div>
        <div class="grid-4">${mealCardsHtml}</div>
      </section>

      <!-- Personalized Food & Exercise Suggestions -->
      <section id="suggestions" class="card card-soft">
        <div class="card-header">
          <h3 class="card-title">
            <span class="section-icon-badge" style="background:var(--bg-surface);color:var(--primary);"><i data-lucide="sparkles"></i></span>
            <span>Food &amp; Exercise Suggestions Based on Your Prescription</span>
          </h3>
          <span class="muted-text" style="font-weight:600;">Visual Guides + Active Medicines</span>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
          ${profileTabsHtml}
        </div>

        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
          <span class="muted-text" style="font-weight:700;">Prescribed Medicines:</span>
          ${medTagsHtml}
        </div>

        ${
          ctx.isDemo
            ? `<div class="alert-box alert-warning" style="margin-bottom:14px;">Demonstration profile only — not an actual patient prescription.</div>`
            : ''
        }

        <h4 style="margin-bottom:10px;font-size:0.95rem;">${t('foodSuggestionsTitle', lang)}</h4>
        <div class="grid-3" style="margin-bottom:18px;">${foodCardsHtml}</div>

        <h4 style="margin-bottom:10px;font-size:0.95rem;">${t('exerciseSuggestionsTitle', lang)}</h4>
        <div class="grid-3" style="margin-bottom:14px;">${exerciseCardsHtml}</div>

        <div class="alert-box alert-info" style="font-size:0.8rem;">${escapeHtml(foodData.safetyNotice)}</div>
      </section>

      <!-- Water Intake & 7-Day Meal History -->
      <section class="split-asymmetric">
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">
              <span class="section-icon-badge" style="background:var(--bg-badge);color:var(--primary);"><i data-lucide="calendar-check"></i></span>
              <span>${t('sevenDayHistory', lang)}</span>
            </h3>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>${t('mealBreakfast', lang)}</th>
                  <th>${t('mealLunch', lang)}</th>
                  <th>${t('mealSnacks', lang)}</th>
                  <th>${t('mealDinner', lang)}</th>
                </tr>
              </thead>
              <tbody>${historyRowsHtml}</tbody>
            </table>
          </div>
        </div>

        <div class="card card-ice">
          <div class="card-header">
            <h3 class="card-title">
              <span class="section-icon-badge" style="background:var(--bg-surface);color:var(--info);"><i data-lucide="droplets"></i></span>
              <span>${t('waterIntakeTitle', lang)}</span>
            </h3>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;">
            <div>
              <div class="kpi-value" style="font-size:2.1rem;">${glasses}</div>
              <div class="muted-text">Glasses Today</div>
            </div>
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn btn-secondary" id="waterMinusBtn">-1 Glass</button>
              <button type="button" class="btn btn-primary" id="waterPlusBtn">+1 Glass</button>
            </div>
          </div>
        </div>
      </section>
    `;

    renderIcons();

    container.querySelectorAll('[data-meal-type]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const mealType = btn.getAttribute('data-meal-type');
        const status = btn.getAttribute('data-meal-status');
        try {
          await apiRequest('/api/meals/checkin', { method: 'POST', body: { mealType, status } });
          showToast(`${translateMealName(mealType, lang)}: ${translateStatus(status, lang)}`);
          await renderNutritionPage();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelector('#waterPlusBtn')?.addEventListener('click', async () => {
      try {
        await apiRequest('/api/water', { method: 'POST', body: { delta: 1 } });
        await renderNutritionPage();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#waterMinusBtn')?.addEventListener('click', async () => {
      try {
        await apiRequest('/api/water', { method: 'POST', body: { delta: -1 } });
        await renderNutritionPage();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelectorAll('[data-profile-key]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        selectedProfileKey = btn.getAttribute('data-profile-key');
        await renderNutritionPage();
      });
    });
  } catch (err) {
    container.innerHTML = `<div class="alert-box alert-danger">${escapeHtml(err.message)}</div>`;
  }
}

initAppShell('nutrition', renderNutritionPage);
