// MediTrack Care – Caregivers with Profile Photo Security & Role Classification (Family / Doctor / Caregiver)

import { apiRequest, getActivePatientId, setActivePatientId } from './api.js';
import { escapeHtml, getState, initAppShell, refreshShell, renderIcons, showToast } from './app.js';
import { t } from './translations.js';

let showCaregiverForm = false;
let editingCaregiverId = null;
let selectedCaregiverId = null;
let caregiversCache = [];

function getInitials(name = '') {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((n) => n[0].toUpperCase())
      .join('') || 'CG'
  );
}

function renderPhotoAvatar(url, name, radius = '12px', size = '46px') {
  if (url) {
    return `<div class="avatar-circle" style="width:${size};height:${size};border-radius:${radius};"><img src="${escapeHtml(url)}" alt="${escapeHtml(name)}" class="avatar-photo-img" /></div>`;
  }
  return `<div class="avatar-circle" style="width:${size};height:${size};border-radius:${radius};">${escapeHtml(getInitials(name))}</div>`;
}

async function renderCaregiversPage() {
  const container = document.getElementById('pageContent');
  const { user, lang } = getState();

  try {
    const data = await apiRequest('/api/caregivers', { includePatientQuery: false });

    if (data.role === 'caregiver') {
      const assigned = data.assignedPatients || [];
      const activePid = getActivePatientId() || assigned[0]?.patient_id;

      container.innerHTML = `
        <section class="welcome-banner">
          <div style="display:flex;align-items:center;gap:14px;">
            ${renderPhotoAvatar(user?.avatarUrl, user?.fullName || 'Caregiver', '16px', '58px')}
            <div>
              <h1>Caregiver Coordination</h1>
              <p class="welcome-subtitle">View records only for patients who have granted you active caregiver permissions.</p>
            </div>
          </div>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
            <label class="btn btn-soft" style="cursor:pointer;">
              <i data-lucide="camera" style="width:15px;height:15px;"></i>
              <span>${user?.avatarUrl ? 'Update My Photo' : 'Upload My Photo *'}</span>
              <input type="file" id="myCaregiverAvatarInput" accept=".jpg,.jpeg,.png,.webp" class="hidden" />
            </label>
            <span class="badge badge-active">Caregiver View</span>
          </div>
        </section>

        <section class="grid-3">
          ${
            assigned.length
              ? assigned
                  .map(
                    (p) => `
                <div class="card" style="display:flex;flex-direction:column;justify-content:space-between;gap:12px;">
                  <div>
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                      ${renderPhotoAvatar(p.patient_avatar_url, p.patient_name)}
                      <span class="badge badge-active">${escapeHtml(p.access_status)}</span>
                    </div>
                    <h3 style="font-size:1.05rem;">${escapeHtml(p.patient_name)}</h3>
                    <div style="color:var(--primary);font-weight:600;font-size:0.82rem;margin-bottom:8px;">
                      ${escapeHtml(p.relationship)} • Age ${escapeHtml(p.patient_age || '-')}
                    </div>
                    <div class="muted-text">Phone: ${escapeHtml(p.patient_contact || '-')}</div>
                    <div class="muted-text" style="margin-top:4px;">Conditions: ${escapeHtml(p.known_health_conditions || 'None listed')}</div>
                  </div>
                  <div style="display:flex;gap:8px;">
                    <button type="button" class="btn ${activePid === p.patient_id ? 'btn-primary' : 'btn-secondary'}" style="flex:1;" data-switch-patient="${p.patient_id}">
                      ${activePid === p.patient_id ? 'Active Patient' : 'Open Patient'}
                    </button>
                    <a href="/family-chat.html" class="btn btn-soft">Chat</a>
                  </div>
                </div>`
                  )
                  .join('')
              : `<div class="alert-box alert-info">No patients have assigned access to your caregiver email yet.</div>`
          }
        </section>
      `;

      renderIcons();
      container.querySelector('#myCaregiverAvatarInput')?.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const fd = new FormData();
        fd.append('avatar', file);
        try {
          const res = await apiRequest('/api/profile/avatar', { method: 'POST', body: fd, includePatientQuery: false });
          if (user) user.avatarUrl = res.avatarUrl;
          refreshShell('caregivers');
          showToast('Caregiver profile photo updated.');
          await renderCaregiversPage();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      container.querySelectorAll('[data-switch-patient]').forEach((btn) => {
        btn.addEventListener('click', () => {
          setActivePatientId(Number(btn.getAttribute('data-switch-patient')));
          showToast('Switched active patient context.');
          window.location.href = '/dashboard.html';
        });
      });
      return;
    }

    // Patient View
    caregiversCache = data.caregivers || [];
    if (!selectedCaregiverId && caregiversCache.length) {
      selectedCaregiverId = caregiversCache[0].id;
    }
    const selectedCg = caregiversCache.find((c) => c.id === selectedCaregiverId) || caregiversCache[0] || null;
    const editing = editingCaregiverId ? caregiversCache.find((c) => c.id === editingCaregiverId) : null;

    container.innerHTML = `
      <!-- Header Banner -->
      <section class="welcome-banner">
        <div style="display:flex;align-items:center;gap:14px;">
          <img src="/assets/images/widget-caregiver.jpg" alt="Caregiver coordination" style="width:68px;height:68px;object-fit:cover;border-radius:14px;border:1px solid var(--border-color);flex-shrink:0;" />
          <div>
            <h1>Caregiver &amp; Doctor Verification</h1>
            <p class="welcome-subtitle">Add family members and your assigned doctor with verified profile photos for secure updates &amp; private chat.</p>
          </div>
        </div>
        <button type="button" class="btn btn-primary" id="openAddCaregiverBtn">
          <i data-lucide="user-plus" style="width:16px;height:16px;"></i> ${t('addCaregiver', lang)}
        </button>
      </section>

      ${
        showCaregiverForm
          ? `
        <section class="card card-soft">
          <div class="card-header">
            <h3 class="card-title">${editing ? 'Edit Caregiver' : t('addCaregiver', lang)}</h3>
            <button type="button" class="btn btn-sm btn-ghost" id="closeCgFormBtn">✕</button>
          </div>
          <form id="caregiverForm" class="form-grid">
            <div class="form-group">
              <label class="form-label" for="cgName">Full Name *</label>
              <input class="form-control" id="cgName" required value="${escapeHtml(editing?.caregiver_name || '')}" placeholder="e.g., Ananya Sharma or Dr. Karthik Rao" />
            </div>
            <div class="form-group">
              <label class="form-label" for="cgRoleType">Circle Role *</label>
              <select class="form-control" id="cgRoleType">
                <option value="family" ${(editing?.caregiver_role_type || 'family') === 'family' ? 'selected' : ''}>Family Member (Spouse / Children)</option>
                <option value="doctor" ${editing?.caregiver_role_type === 'doctor' ? 'selected' : ''}>Assigned Family Doctor</option>
                <option value="caregiver" ${editing?.caregiver_role_type === 'caregiver' ? 'selected' : ''}>Professional Caregiver</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="cgContact">Contact Number *</label>
              <input class="form-control" id="cgContact" required value="${escapeHtml(editing?.contact_number || '')}" placeholder="+91 98480 44556" />
            </div>
            <div class="form-group">
              <label class="form-label" for="cgEmail">Email Address *</label>
              <input type="email" class="form-control" id="cgEmail" required value="${escapeHtml(editing?.email || '')}" placeholder="caregiver@example.com" />
            </div>
            <div class="form-group">
              <label class="form-label" for="cgRelation">Relationship *</label>
              <input class="form-control" id="cgRelation" required value="${escapeHtml(editing?.relationship || '')}" placeholder="Spouse / Daughter / Family Physician" />
            </div>
            <div class="form-group">
              <label class="form-label" for="cgStatus">Access Status</label>
              <select class="form-control" id="cgStatus">
                ${['active', 'paused', 'revoked']
                  .map((st) => `<option value="${st}" ${(editing?.access_status || 'active') === st ? 'selected' : ''}>${st}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="form-group full-width">
              <label class="form-label" for="cgAvatarFile">Profile Photo * (Identity Verification)</label>
              <input type="file" id="cgAvatarFile" class="form-control" accept=".jpg,.jpeg,.png,.webp" ${editing ? '' : 'required'} />
            </div>
            <div class="form-group full-width">
              <label class="form-label" for="cgNotes">Follow-Up Notes</label>
              <textarea class="form-control" id="cgNotes" placeholder="Care coordination notes...">${escapeHtml(editing?.follow_up_notes || '')}</textarea>
            </div>
            <div class="form-group full-width" style="display:flex;flex-direction:row;gap:10px;">
              <button type="submit" class="btn btn-primary">${editing ? 'Update Caregiver' : 'Save Caregiver'}</button>
              <button type="button" class="btn btn-secondary" id="cancelCgFormBtn">Cancel</button>
            </div>
          </form>
        </section>`
          : ''
      }

      <!-- 3-Column Caregiver Cards -->
      <section class="grid-3">
        ${
          caregiversCache.length
            ? caregiversCache
                .map(
                  (c) => `
              <div class="card" data-select-cg="${c.id}" style="cursor:pointer;border:${selectedCg?.id === c.id ? '2px solid var(--primary)' : '1px solid var(--border-color)'};">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                  ${renderPhotoAvatar(c.avatar_url, c.caregiver_name, '14px', '52px')}
                  <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
                    <span class="badge ${c.access_status === 'active' ? 'badge-active' : 'badge-revoked'}">${
                      c.access_status === 'active' ? 'Active Access' : escapeHtml(c.access_status || 'paused')
                    }</span>
                    <span class="badge ${c.avatar_url ? 'badge-taken' : 'badge-warning'}" style="font-size:0.7rem;">
                      ${c.avatar_url ? '✓ Photo Verified' : 'Upload Photo'}
                    </span>
                  </div>
                </div>
                <h3 style="font-size:1.02rem;margin-bottom:2px;">${escapeHtml(c.caregiver_name)}</h3>
                <div style="color:var(--primary);font-weight:600;font-size:0.8rem;margin-bottom:8px;">
                  ${escapeHtml(c.relationship)} • ${c.caregiver_role_type === 'doctor' ? 'Doctor' : c.caregiver_role_type === 'family' ? 'Family' : 'Caregiver'}
                </div>
                <div class="muted-text">Phone: ${escapeHtml(c.contact_number)}</div>
                <div class="muted-text" style="margin-bottom:10px;">Email: ${escapeHtml(c.email)}</div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <label class="btn btn-pill btn-soft" style="cursor:pointer;" onclick="event.stopPropagation()">
                    <i data-lucide="camera" style="width:13px;height:13px;"></i> Photo
                    <input type="file" accept=".jpg,.jpeg,.png,.webp" class="hidden" data-upload-cg-avatar="${c.id}" />
                  </label>
                  <button type="button" class="btn btn-pill btn-secondary" data-edit-cg="${c.id}">Edit</button>
                  <button type="button" class="btn btn-pill btn-danger" data-del-cg="${c.id}">Delete</button>
                </div>
              </div>`
                )
                .join('')
            : `<div class="alert-box alert-info" style="grid-column:1/-1;">No caregivers added yet. Click "+ Add Caregiver" above.</div>`
        }
      </section>

      <!-- Bottom 2-Column Row: Follow-Up Notes & Authorized Access Controls -->
      ${
        selectedCg
          ? `
        <section class="grid-2">
          <div class="card">
            <div class="card-header">
              <h3 class="card-title">
                <span class="section-icon-badge" style="background:var(--bg-badge);color:var(--primary);"><i data-lucide="message-square"></i></span>
                <span>Caregiver Follow-Up Notes</span>
              </h3>
            </div>
            <div class="dose-list" style="margin-bottom:14px;">
              ${caregiversCache
                .filter((c) => c.follow_up_notes)
                .map(
                  (c) => `
                  <div class="inner-row-card" style="flex-direction:column;align-items:flex-start;">
                    <div style="font-weight:700;font-size:0.84rem;">${escapeHtml(c.caregiver_name)}</div>
                    <div class="muted-text">${escapeHtml(c.follow_up_notes)}</div>
                  </div>`
                )
                .join('') || `<div class="muted-text">No follow-up notes recorded yet.</div>`}
            </div>
            <form id="quickNoteForm" style="display:flex;gap:8px;">
              <input type="text" id="quickNoteInput" class="form-control" placeholder="Write a follow-up note for ${escapeHtml(selectedCg.caregiver_name)}..." required />
              <button type="submit" class="btn btn-primary">Post</button>
            </form>
          </div>

          <div class="card">
            <div class="card-header">
              <h3 class="card-title">
                <span class="section-icon-badge" style="background:var(--bg-badge);color:var(--primary);"><i data-lucide="lock"></i></span>
                <span>Authorized Access Controls (${escapeHtml(selectedCg.caregiver_name)})</span>
              </h3>
            </div>
            <div class="dose-list">
              ${[
                { key: 'canViewMedications', field: 'can_view_medications', title: 'Medication Activity Visibility', desc: 'Share medication schedules & details' },
                { key: 'canViewDoseStatus', field: 'can_view_dose_status', title: 'Dose Status Visibility', desc: 'Share Taken / Pending / Missed dose status' },
                { key: 'canViewMealCheckins', field: 'can_view_meal_checkins', title: 'Meal Yes / No Check-in Visibility', desc: 'Share Breakfast, Lunch, Snacks & Dinner check-ins' },
                { key: 'canViewReminders', field: 'can_view_reminders', title: 'Reminders Visibility', desc: 'Share upcoming & missed dose alerts' },
                { key: 'canManageSchedules', field: 'can_manage_schedules', title: 'Allow Schedule Management', desc: 'Permit adding or editing medication schedules' }
              ]
                .map(
                  (perm) => `
                <div class="inner-row-card">
                  <div>
                    <div style="font-weight:700;font-size:0.86rem;">${perm.title}</div>
                    <div class="muted-text" style="font-size:0.76rem;">${perm.desc}</div>
                  </div>
                  <label class="toggle-switch">
                    <input type="checkbox" data-perm-toggle="${perm.key}" ${selectedCg[perm.field] ? 'checked' : ''} />
                    <span class="toggle-slider"></span>
                  </label>
                </div>`
                )
                .join('')}
            </div>
          </div>
        </section>`
          : ''
      }
    `;

    renderIcons();

    container.querySelector('#openAddCaregiverBtn')?.addEventListener('click', () => {
      editingCaregiverId = null;
      showCaregiverForm = true;
      renderCaregiversPage();
    });
    container.querySelector('#closeCgFormBtn')?.addEventListener('click', () => {
      showCaregiverForm = false;
      editingCaregiverId = null;
      renderCaregiversPage();
    });
    container.querySelector('#cancelCgFormBtn')?.addEventListener('click', () => {
      showCaregiverForm = false;
      editingCaregiverId = null;
      renderCaregiversPage();
    });

    container.querySelector('#caregiverForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const avatarFile = document.getElementById('cgAvatarFile')?.files?.[0];
      if (!editing && !avatarFile) {
        showToast('Please select a profile photo for this caregiver.', 'error');
        return;
      }

      const payload = {
        caregiverName: document.getElementById('cgName').value.trim(),
        caregiverRoleType: document.getElementById('cgRoleType').value,
        contactNumber: document.getElementById('cgContact').value.trim(),
        email: document.getElementById('cgEmail').value.trim(),
        relationship: document.getElementById('cgRelation').value.trim(),
        accessStatus: document.getElementById('cgStatus').value,
        followUpNotes: document.getElementById('cgNotes').value.trim(),
        canViewMedications: editing ? Boolean(editing.can_view_medications) : true,
        canViewDoseStatus: editing ? Boolean(editing.can_view_dose_status) : true,
        canViewMealCheckins: editing ? Boolean(editing.can_view_meal_checkins) : true,
        canViewReminders: editing ? Boolean(editing.can_view_reminders) : true,
        canManageSchedules: editing ? Boolean(editing.can_manage_schedules) : false
      };

      try {
        let savedId = editing?.id;
        if (editing) {
          await apiRequest(`/api/caregivers/${editing.id}`, { method: 'PUT', body: payload, includePatientQuery: false });
        } else {
          const res = await apiRequest('/api/caregivers', { method: 'POST', body: payload, includePatientQuery: false });
          savedId = res.caregiverId;
        }
        if (avatarFile && savedId) {
          const fd = new FormData();
          fd.append('avatar', avatarFile);
          await apiRequest(`/api/caregivers/${savedId}/avatar`, { method: 'POST', body: fd, includePatientQuery: false });
        }
        showToast(editing ? 'Caregiver updated.' : 'Caregiver added with verified photo.');
        showCaregiverForm = false;
        editingCaregiverId = null;
        await renderCaregiversPage();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelectorAll('[data-upload-cg-avatar]').forEach((input) => {
      input.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        const cgId = input.getAttribute('data-upload-cg-avatar');
        if (!file) return;
        const fd = new FormData();
        fd.append('avatar', file);
        try {
          await apiRequest(`/api/caregivers/${cgId}/avatar`, { method: 'POST', body: fd, includePatientQuery: false });
          showToast('Caregiver profile photo updated.');
          await renderCaregiversPage();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-select-cg]').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('button') || e.target.closest('label')) return;
        selectedCaregiverId = Number(card.getAttribute('data-select-cg'));
        renderCaregiversPage();
      });
    });

    container.querySelectorAll('[data-edit-cg]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        editingCaregiverId = Number(btn.getAttribute('data-edit-cg'));
        showCaregiverForm = true;
        renderCaregiversPage();
      });
    });

    container.querySelectorAll('[data-del-cg]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = Number(btn.getAttribute('data-del-cg'));
        if (!window.confirm('Remove this caregiver and revoke access?')) return;
        try {
          await apiRequest(`/api/caregivers/${id}`, { method: 'DELETE', includePatientQuery: false });
          if (selectedCaregiverId === id) selectedCaregiverId = null;
          showToast('Caregiver removed.');
          await renderCaregiversPage();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelector('#quickNoteForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!selectedCg) return;
      const note = document.getElementById('quickNoteInput').value.trim();
      if (!note) return;
      try {
        await apiRequest(`/api/caregivers/${selectedCg.id}`, {
          method: 'PUT',
          body: {
            caregiverName: selectedCg.caregiver_name,
            caregiverRoleType: selectedCg.caregiver_role_type || 'family',
            contactNumber: selectedCg.contact_number,
            email: selectedCg.email,
            relationship: selectedCg.relationship,
            accessStatus: selectedCg.access_status || 'active',
            followUpNotes: note,
            canViewMedications: Boolean(selectedCg.can_view_medications),
            canViewDoseStatus: Boolean(selectedCg.can_view_dose_status),
            canViewMealCheckins: Boolean(selectedCg.can_view_meal_checkins),
            canViewReminders: Boolean(selectedCg.can_view_reminders),
            canManageSchedules: Boolean(selectedCg.can_manage_schedules)
          },
          includePatientQuery: false
        });
        showToast('Follow-up note posted.');
        await renderCaregiversPage();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelectorAll('[data-perm-toggle]').forEach((cb) => {
      cb.addEventListener('change', async () => {
        if (!selectedCg) return;
        const permState = {
          canViewMedications: Boolean(selectedCg.can_view_medications),
          canViewDoseStatus: Boolean(selectedCg.can_view_dose_status),
          canViewMealCheckins: Boolean(selectedCg.can_view_meal_checkins),
          canViewReminders: Boolean(selectedCg.can_view_reminders),
          canManageSchedules: Boolean(selectedCg.can_manage_schedules)
        };
        permState[cb.getAttribute('data-perm-toggle')] = cb.checked;

        try {
          await apiRequest(`/api/caregivers/${selectedCg.id}`, {
            method: 'PUT',
            body: {
              caregiverName: selectedCg.caregiver_name,
              caregiverRoleType: selectedCg.caregiver_role_type || 'family',
              contactNumber: selectedCg.contact_number,
              email: selectedCg.email,
              relationship: selectedCg.relationship,
              accessStatus: selectedCg.access_status || 'active',
              followUpNotes: selectedCg.follow_up_notes || '',
              ...permState
            },
            includePatientQuery: false
          });
          showToast('Caregiver permissions updated.');
          await renderCaregiversPage();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  } catch (err) {
    container.innerHTML = `<div class="alert-box alert-danger">${escapeHtml(err.message)}</div>`;
  }
}

initAppShell('caregivers', renderCaregiversPage);
