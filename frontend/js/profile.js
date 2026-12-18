// MediTrack Care – Patient Profile with Required Profile Photo Security

import { apiRequest } from './api.js';
import { applyLanguage, escapeHtml, getState, initAppShell, refreshShell, renderIcons, showToast } from './app.js';
import { LANGUAGES, t } from './translations.js';

function getInitials(name = 'P') {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((n) => n[0].toUpperCase())
      .join('') || 'PT'
  );
}

async function renderProfilePage() {
  const container = document.getElementById('pageContent');
  const { user, lang } = getState();

  try {
    const data = await apiRequest('/api/profile');
    const p = data.profile;
    const canEdit = data.canEdit;
    const hasPhoto = Boolean(p.avatarUrl);

    container.innerHTML = `
      <!-- Profile Header Banner -->
      <section class="welcome-banner">
        <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;">
          <div class="avatar-circle" style="width:68px;height:68px;font-size:1.3rem;">
            ${
              hasPhoto
                ? `<img src="${escapeHtml(p.avatarUrl)}" alt="${escapeHtml(p.fullName)}" class="avatar-photo-img" />`
                : escapeHtml(getInitials(p.fullName))
            }
          </div>
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <h1>${escapeHtml(p.fullName)}</h1>
              <span class="badge ${hasPhoto ? 'badge-taken' : 'badge-warning'}">
                ${hasPhoto ? '✓ Verified Photo' : 'Photo Required for Identity Verification'}
              </span>
            </div>
            <p class="welcome-subtitle">
              Age: ${escapeHtml(p.age ?? '-')} • Patient ID: #MT-${escapeHtml(p.id)}
            </p>
          </div>
        </div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
          <label class="btn btn-soft" style="cursor:pointer;">
            <i data-lucide="camera" style="width:15px;height:15px;"></i>
            <span>${hasPhoto ? 'Change Profile Photo' : 'Upload Profile Photo *'}</span>
            <input type="file" id="profAvatarInput" accept="image/*,.heic,.heif,.avif,.tiff,.tif,.bmp,.gif,.webp,.png,.jpg,.jpeg" class="hidden" />
          </label>
          ${
            canEdit
              ? `<button type="submit" form="profileForm" class="btn btn-primary">
                  <i data-lucide="save" style="width:15px;height:15px;"></i> Save Profile
                </button>`
              : `<span class="badge badge-neutral">Caregiver Read-Only</span>`
          }
        </div>
      </section>

      ${
        !hasPhoto
          ? `<div class="alert-box alert-warning">Profile Photo Security: Please upload a clear profile photo so caregivers and your family doctor can visually verify your account in Private Chat.</div>`
          : ''
      }
      ${!canEdit ? `<div class="alert-box alert-info">Caregivers can view patient profile details for safety awareness. Only the patient can edit this profile.</div>` : ''}

      <form id="profileForm" class="split-asymmetric">
        <!-- Left Card: Personal & Contact Information -->
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">
              <span class="section-icon-badge" style="background:var(--bg-badge);color:var(--primary);"><i data-lucide="user-round"></i></span>
              <span>Personal &amp; Contact Information</span>
            </h3>
          </div>
          <div class="form-grid">
            <div class="form-group">
              <label class="form-label" for="profName">Full Name *</label>
              <input class="form-control" id="profName" required ${!canEdit ? 'disabled' : ''} value="${escapeHtml(p.fullName)}" />
            </div>
            <div class="form-group">
              <label class="form-label" for="profAge">Age</label>
              <input type="number" class="form-control" id="profAge" min="1" max="120" ${!canEdit ? 'disabled' : ''} value="${escapeHtml(p.age ?? '')}" />
            </div>
            <div class="form-group">
              <label class="form-label" for="profPhone">Phone Number *</label>
              <input class="form-control" id="profPhone" required ${!canEdit ? 'disabled' : ''} value="${escapeHtml(p.contactNumber)}" />
            </div>
            <div class="form-group">
              <label class="form-label" for="profLang">${t('languageLabel', lang)}</label>
              <select class="form-control" id="profLang" ${!canEdit ? 'disabled' : ''}>
                ${LANGUAGES.map((l) => `<option value="${l.code}" ${p.preferredLanguage === l.code ? 'selected' : ''}>${l.label}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="profDob">Date of Birth</label>
              <input type="date" class="form-control" id="profDob" ${!canEdit ? 'disabled' : ''} value="${escapeHtml(p.dateOfBirth || '')}" />
            </div>
            <div class="form-group">
              <label class="form-label" for="profEmail">Email Address *</label>
              <input type="email" class="form-control" id="profEmail" required ${!canEdit ? 'disabled' : ''} value="${escapeHtml(p.email)}" />
            </div>
            <div class="form-group full-width">
              <label class="form-label" for="profDiet">Dietary Preferences</label>
              <input class="form-control" id="profDiet" ${!canEdit ? 'disabled' : ''} value="${escapeHtml(p.dietaryPreferences || '')}" />
            </div>
            <div class="form-group full-width">
              <label class="form-label" for="profMobility">Mobility Limitations</label>
              <input class="form-control" id="profMobility" ${!canEdit ? 'disabled' : ''} value="${escapeHtml(p.mobilityLimitations || '')}" />
            </div>
          </div>
        </div>

        <!-- Right Column: Emergency Contact + Health Notes -->
        <div class="stack-col">
          <div class="card card-blush" style="border:2px solid var(--accent-soft);">
            <div class="card-header">
              <h3 class="card-title">
                <span class="section-icon-badge" style="background:var(--accent-soft);color:var(--accent);"><i data-lucide="phone-call"></i></span>
                <span>Emergency Contact Details</span>
              </h3>
              <span class="badge badge-warning">Priority Contact</span>
            </div>
            <div class="form-grid">
              <div class="form-group">
                <label class="form-label" for="profEmergencyName">Emergency Contact Name</label>
                <input class="form-control" id="profEmergencyName" ${!canEdit ? 'disabled' : ''} value="${escapeHtml(p.emergencyContactName || '')}" />
              </div>
              <div class="form-group">
                <label class="form-label" for="profEmergencyPhone">Emergency Phone</label>
                <input class="form-control" id="profEmergencyPhone" ${!canEdit ? 'disabled' : ''} value="${escapeHtml(p.emergencyContactPhone || '')}" />
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <h3 class="card-title">
                <span class="section-icon-badge" style="background:var(--bg-badge);color:var(--primary);"><i data-lucide="file-text"></i></span>
                <span>Health Notes</span>
              </h3>
            </div>
            <div class="form-grid">
              <div class="form-group full-width">
                <label class="form-label" for="profConditions">Known Health Conditions</label>
                <input class="form-control" id="profConditions" ${!canEdit ? 'disabled' : ''} value="${escapeHtml(p.knownHealthConditions || '')}" />
              </div>
              <div class="form-group full-width">
                <label class="form-label" for="profAllergies">Allergies</label>
                <input class="form-control" id="profAllergies" ${!canEdit ? 'disabled' : ''} value="${escapeHtml(p.allergies || '')}" />
              </div>
              <div class="form-group full-width">
                <label class="form-label" for="profNotes">Relevant Health Notes</label>
                <textarea class="form-control" id="profNotes" ${!canEdit ? 'disabled' : ''}>${escapeHtml(p.relevantHealthNotes || '')}</textarea>
              </div>
            </div>
          </div>
        </div>
      </form>
    `;

    renderIcons();

    container.querySelector('#profAvatarInput')?.addEventListener('change', async (e) => {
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
        const res = await apiRequest('/api/profile/avatar', { method: 'POST', body: fd, isFormData: true, includePatientQuery: false });
        if (user) user.avatarUrl = res.avatarUrl;
        showToast('Profile photo updated.');
        refreshShell('profile');
        await renderProfilePage();
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        e.target.value = '';
      }
    });

    if (canEdit) {
      container.querySelector('#profileForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const ageVal = document.getElementById('profAge').value;
        const nextLang = document.getElementById('profLang').value;
        try {
          await apiRequest('/api/profile', {
            method: 'PUT',
            body: {
              fullName: document.getElementById('profName').value.trim(),
              age: ageVal ? Number(ageVal) : null,
              dateOfBirth: document.getElementById('profDob').value || null,
              contactNumber: document.getElementById('profPhone').value.trim(),
              email: document.getElementById('profEmail').value.trim(),
              preferredLanguage: nextLang,
              emergencyContactName: document.getElementById('profEmergencyName').value.trim(),
              emergencyContactPhone: document.getElementById('profEmergencyPhone').value.trim(),
              knownHealthConditions: document.getElementById('profConditions').value.trim(),
              allergies: document.getElementById('profAllergies').value.trim(),
              dietaryPreferences: document.getElementById('profDiet').value.trim(),
              mobilityLimitations: document.getElementById('profMobility').value.trim(),
              relevantHealthNotes: document.getElementById('profNotes').value.trim()
            }
          });
          applyLanguage(nextLang);
          refreshShell('profile');
          showToast('Patient profile saved.');
          await renderProfilePage();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }
  } catch (err) {
    container.innerHTML = `<div class="alert-box alert-danger">${escapeHtml(err.message)}</div>`;
  }
}

initAppShell('profile', renderProfilePage);
