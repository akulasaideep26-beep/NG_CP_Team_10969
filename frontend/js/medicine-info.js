// MediTrack Care – Medicine Information (Master-Detail with Scanned Photo & Clinical Cards)

import { apiRequest } from './api.js';
import { escapeHtml, getState, initAppShell, renderIcons } from './app.js';
import { t } from './translations.js';

let selectedMedIdentifier = new URLSearchParams(window.location.search).get('med') || '';
let searchQuery = new URLSearchParams(window.location.search).get('q') || '';

function renderDetailCard(detail, lang) {
  if (!detail) {
    return `<div class="card"><div class="muted-text">Select a medicine on the left to inspect its verified monograph.</div></div>`;
  }

  const photoHtml = detail.imageUrl
    ? `<div style="margin-bottom:18px;display:flex;align-items:center;gap:16px;padding:14px;border-radius:16px;background:var(--bg-surface-soft);border:1px solid var(--border-color);flex-wrap:wrap;">
         <img src="${escapeHtml(detail.imageUrl)}" alt="${escapeHtml(detail.medicineName)}" style="width:128px;height:128px;object-fit:cover;border-radius:14px;border:1px solid var(--border-color);" />
         <div>
           <span class="badge badge-taken" style="margin-bottom:6px;">Uploaded Packaging Photo</span>
           <div class="muted-text">This scanned photo is linked to your medication schedule and full-screen tablet alarm.</div>
         </div>
       </div>`
    : '';

  if (!detail.available) {
    return `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:14px;">
          <div>
            <h2 style="font-size:1.45rem;">${escapeHtml(detail.medicineName)}</h2>
            <div class="muted-text">Brands: ${escapeHtml(detail.brand)} • Strength: ${escapeHtml(detail.strength)}</div>
          </div>
          <span class="badge badge-warning">No Verified Record</span>
        </div>
        ${photoHtml}
        <div class="alert-box alert-warning" style="margin-bottom:12px;">
          ${escapeHtml(detail.message || t('medInfoUnavailable', lang))}
        </div>
        <div class="alert-box alert-info">${escapeHtml(detail.disclaimer)}</div>
      </div>
    `;
  }

  return `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:16px;flex-wrap:wrap;">
        <div>
          <div style="font-size:0.74rem;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:var(--primary);margin-bottom:4px;">
            ${escapeHtml(detail.medicineCategory)}
          </div>
          <h2 style="font-size:1.55rem;margin-bottom:4px;">${escapeHtml(detail.medicineName)} <span class="muted-text" style="font-family:var(--font-body);font-size:0.92rem;font-weight:500;">(${escapeHtml(detail.genericName)})</span></h2>
          <div class="muted-text">Brands: <strong>${escapeHtml(detail.brand)}</strong> • Strength: <strong>${escapeHtml(detail.strength)}</strong></div>
        </div>
        <span class="badge badge-taken">${escapeHtml(detail.trustedSource)}</span>
      </div>

      ${photoHtml}

      <div class="grid-2" style="margin-bottom:16px;">
        <div class="inner-row-card" style="flex-direction:column;align-items:flex-start;">
          <div style="font-weight:700;font-size:0.86rem;color:var(--primary);">General Uses</div>
          <p style="font-size:0.9rem;color:var(--text-secondary);">${escapeHtml(detail.generalUses)}</p>
        </div>
        <div class="inner-row-card" style="flex-direction:column;align-items:flex-start;">
          <div style="font-weight:700;font-size:0.86rem;color:var(--info);">Food-Related Information</div>
          <p style="font-size:0.9rem;color:var(--text-secondary);">${escapeHtml(detail.foodInteractions)}</p>
        </div>
        <div class="inner-row-card" style="flex-direction:column;align-items:flex-start;">
          <div style="font-weight:700;font-size:0.86rem;color:var(--warning-text, var(--warning));">Common Side Effects</div>
          <p style="font-size:0.9rem;color:var(--text-secondary);">${escapeHtml(detail.commonSideEffects)}</p>
        </div>
        <div class="inner-row-card" style="flex-direction:column;align-items:flex-start;">
          <div style="font-weight:700;font-size:0.86rem;color:var(--danger-text, var(--danger));">Important Precautions</div>
          <p style="font-size:0.9rem;color:var(--text-secondary);">${escapeHtml(detail.importantPrecautions)}</p>
        </div>
      </div>

      <div class="inner-row-card" style="flex-direction:column;align-items:flex-start;margin-bottom:14px;">
        <div style="font-weight:700;font-size:0.86rem;color:var(--accent);">Storage Instructions</div>
        <p style="font-size:0.9rem;color:var(--text-secondary);">${escapeHtml(detail.storageInstructions)}</p>
      </div>

      <div class="alert-box alert-info" style="font-size:0.82rem;">
        <i data-lucide="shield-alert" style="flex-shrink:0;width:16px;height:16px;"></i>
        <span>
          ${escapeHtml(detail.disclaimer)}
          ${detail.sourceUrl ? ` <a href="${escapeHtml(detail.sourceUrl)}" target="_blank" rel="noopener noreferrer">Official Reference ↗</a>` : ''}
        </span>
      </div>
    </div>
  `;
}

async function renderMedicineInfoPage() {
  const container = document.getElementById('pageContent');
  const { lang } = getState();

  try {
    const data = await apiRequest(`/api/medicine-information?q=${encodeURIComponent(searchQuery)}`);
    const saved = data.savedMedicines || [];
    const catalog = data.verifiedCatalog || [];

    const seenIds = new Set();
    const listItems = [];
    for (const m of saved) {
      const key = String(m.medicineInfoId || m.medicineName);
      if (m.medicineInfoId) seenIds.add(m.medicineInfoId);
      if (!searchQuery || m.medicineName.toLowerCase().includes(searchQuery.toLowerCase()) || m.brand.toLowerCase().includes(searchQuery.toLowerCase())) {
        listItems.push({
          key,
          title: m.medicineName,
          sub: m.brand,
          imageUrl: m.imageUrl || null,
          isSaved: true
        });
      }
    }
    for (const c of catalog) {
      if (!seenIds.has(c.medicine_info_id)) {
        listItems.push({
          key: String(c.medicine_info_id),
          title: c.medicine_name,
          sub: c.brand_examples || c.generic_name,
          imageUrl: c.image_url || null,
          isSaved: false
        });
      }
    }

    if (!selectedMedIdentifier && listItems.length) {
      selectedMedIdentifier = listItems[0].key;
    }

    let detail = null;
    if (selectedMedIdentifier) {
      detail = await apiRequest(`/api/medicine-information/${encodeURIComponent(selectedMedIdentifier)}`);
    }

    container.innerHTML = `
      <!-- Header Banner -->
      <section class="welcome-banner">
        <div>
          <h1>${t('navMedicineInfo', lang)}</h1>
          <p class="welcome-subtitle">Verified monograph details, food interactions, precautions, and scanned packaging photos.</p>
        </div>
        <span class="badge badge-taken">✓ Verified Medical Sources</span>
      </section>

      <!-- Master-Detail Split -->
      <section class="medinfo-split">
        <div class="card">
          <div class="card-header" style="margin-bottom:12px;">
            <h3 class="card-title" style="font-size:1rem;">
              <i data-lucide="pill" style="width:17px;height:17px;color:var(--primary);"></i>
              <span>Medicines (${listItems.length})</span>
            </h3>
          </div>
          <form id="medInfoSearchForm" style="margin-bottom:14px;">
            <input type="search" id="medInfoSearchInput" class="form-control" style="min-height:38px;font-size:0.86rem;" value="${escapeHtml(searchQuery)}" placeholder="Filter medicines..." />
          </form>
          <div class="dose-list">
            ${
              listItems.length
                ? listItems
                    .map(
                      (item) => `
                    <button type="button" class="inner-row-card" data-select-med="${escapeHtml(item.key)}"
                      style="width:100%;text-align:left;cursor:pointer;${
                        item.key === selectedMedIdentifier
                          ? 'background:var(--bg-surface-soft);border-color:var(--primary);'
                          : ''
                      }">
                      <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                        ${
                          item.imageUrl
                            ? `<img src="${escapeHtml(item.imageUrl)}" alt="" style="width:34px;height:34px;border-radius:8px;object-fit:cover;flex-shrink:0;" />`
                            : ''
                        }
                        <div style="min-width:0;">
                          <div style="font-weight:700;font-size:0.88rem;">${escapeHtml(item.title)}</div>
                          <div class="muted-text" style="font-size:0.76rem;">${escapeHtml(item.sub)}</div>
                        </div>
                      </div>
                      <span class="muted-text">›</span>
                    </button>`
                    )
                    .join('')
                : `<div class="muted-text">No medicines match this filter.</div>`
            }
          </div>
        </div>

        <div>${renderDetailCard(detail, lang)}</div>
      </section>
    `;

    renderIcons();

    container.querySelector('#medInfoSearchForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      searchQuery = document.getElementById('medInfoSearchInput').value.trim();
      renderMedicineInfoPage();
    });

    container.querySelectorAll('[data-select-med]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedMedIdentifier = btn.getAttribute('data-select-med');
        renderMedicineInfoPage();
      });
    });
  } catch (err) {
    container.innerHTML = `<div class="alert-box alert-danger">${escapeHtml(err.message)}</div>`;
  }
}

initAppShell('medicine-info', renderMedicineInfoPage);
