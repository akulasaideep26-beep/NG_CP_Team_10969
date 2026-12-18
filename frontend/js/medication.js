// MediTrack Care – Medication Schedule (Strict OCR/Vision Validation, Package Scan, Manual Entry, Timeline & Calendar)

import { apiRequest } from './api.js';
import { escapeHtml, getState, initAppShell, renderIcons, showToast } from './app.js';
import {
  formatTime12,
  getISTNowParts,
  readTime12PickerByForm,
  readTime12PickerById,
  renderTime12PickerHtml,
  setTime12PickerById
} from './time-utils.js';
import { t, translateFoodInstruction, translateMealName, translateStatus } from './translations.js';
import { getStoredToken } from './api.js';

let activePanel = null; // null | 'prescription' | 'medicine' | 'manual'
let reportsCache = [];
let pendingReportDraft = null;
let reportExtracting = false;
let showFullMonthCalendar = false;
let selectedDate = getISTNowParts().isoDate;
let calendarMonth = new Date(`${selectedDate}T00:00:00`);
let editingScheduleId = null;
let pendingPrescriptionScan = null;
let prescriptionScanError = '';
let pendingMedicineScan = null;
let medicineScanError = '';
let cameraStream = null;
let schedulesCache = [];

function notifyScheduleSync(scheduleId = null) {
  window.dispatchEvent(new CustomEvent('meditrack:schedules-updated', { detail: { scheduleId } }));
}

function addDaysISO(isoDate, days) {
  const num = Number(days);
  if (!isoDate || !Number.isFinite(num) || num <= 0) return '';
  const d = new Date(`${isoDate}T00:00:00+05:30`);
  d.setDate(d.getDate() + num);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(d);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

function isoToDDMMYYYY(iso) {
  if (!iso) return '';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(iso);
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function ddmmyyyyToISO(val) {
  if (!val) return '';
  const trimmed = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const m = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (!m) return '';
  const dd = m[1].padStart(2, '0');
  const mm = m[2].padStart(2, '0');
  const yyyy = m[3];
  return `${yyyy}-${mm}-${dd}`;
}

function stopCameraStream() {
  if (cameraStream) {
    cameraStream.getTracks().forEach((tr) => tr.stop());
    cameraStream = null;
  }
}

async function openCameraModal(onCapturedFile) {
  stopCameraStream();
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-card">
      <div class="card-header">
        <h3 class="card-title"><i data-lucide="camera"></i> Camera Capture</h3>
        <button type="button" class="btn btn-sm btn-ghost" id="closeCamModal">✕</button>
      </div>
      <div id="camError" class="alert-box alert-warning hidden" style="margin-bottom:12px;"></div>
      <video id="camVideo" autoplay playsinline style="width:100%;border-radius:14px;background:#0f172a;max-height:360px;"></video>
      <canvas id="camCanvas" class="hidden"></canvas>
      <div style="display:flex;gap:10px;margin-top:14px;justify-content:flex-end;">
        <button type="button" class="btn btn-secondary" id="cancelCamBtn">Cancel</button>
        <button type="button" class="btn btn-primary" id="captureCamBtn"><i data-lucide="aperture"></i> Capture Photo</button>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);
  renderIcons();

  const close = () => {
    stopCameraStream();
    backdrop.remove();
  };
  backdrop.querySelector('#closeCamModal').addEventListener('click', close);
  backdrop.querySelector('#cancelCamBtn').addEventListener('click', close);

  const video = backdrop.querySelector('#camVideo');
  const errEl = backdrop.querySelector('#camError');

  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    video.srcObject = cameraStream;
  } catch (err) {
    errEl.textContent = `Camera unavailable (${err.message}). Please use the Upload Image button instead.`;
    errEl.classList.remove('hidden');
    backdrop.querySelector('#captureCamBtn').disabled = true;
  }

  backdrop.querySelector('#captureCamBtn').addEventListener('click', () => {
    const canvas = backdrop.querySelector('#camCanvas');
    canvas.width = video.videoWidth || 1024;
    canvas.height = video.videoHeight || 768;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (blob) {
        const file = new File([blob], `camera-capture-${Date.now()}.png`, { type: 'image/png' });
        close();
        onCapturedFile(file);
      }
    }, 'image/png');
  });
}

function renderWeekStripHtml() {
  const base = new Date(`${selectedDate}T00:00:00`);
  const days = [];
  for (let offset = -3; offset <= 3; offset++) {
    const d = new Date(base);
    d.setDate(base.getDate() + offset);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    days.push({
      iso,
      dayName: d.toLocaleDateString(undefined, { weekday: 'short' }),
      dayNum: String(d.getDate()).padStart(2, '0')
    });
  }

  return `
    <div class="week-strip">
      ${days
        .map(
          (d) => `
        <button type="button" class="week-day-pill ${d.iso === selectedDate ? 'active' : ''}" data-cal-date="${d.iso}">
          <div class="week-day-name">${escapeHtml(d.dayName)}</div>
          <div class="week-day-num">${escapeHtml(d.dayNum)}</div>
        </button>`
        )
        .join('')}
    </div>
  `;
}

function renderFullMonthCalendarHtml(schedules) {
  const year = calendarMonth.getFullYear();
  const month = calendarMonth.getMonth();
  const monthTitle = calendarMonth.toLocaleString(undefined, { month: 'long', year: 'numeric' });
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayStr = getISTNowParts().isoDate;

  const cells = [];
  for (let i = 0; i < firstDay; i++) {
    cells.push('<div class="calendar-day" style="opacity:0.35;cursor:default;"></div>');
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const activeCount = schedules.filter(
      (s) => s.start_date <= dateStr && (!s.end_date || s.end_date >= dateStr)
    ).length;

    cells.push(`
      <div class="calendar-day ${dateStr === todayStr ? 'today' : ''} ${dateStr === selectedDate ? 'selected' : ''}" data-cal-date="${dateStr}">
        <div style="font-weight:700;">${d}</div>
        ${activeCount ? `<div class="badge badge-neutral" style="margin-top:4px;font-size:0.68rem;">${activeCount} med(s)</div>` : ''}
      </div>
    `);
  }

  return `
    <div style="margin-bottom:18px;padding:16px;border-radius:16px;background:var(--bg-surface-soft);border:1px solid var(--border-color);">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <button type="button" class="btn btn-sm btn-secondary" id="calPrevMonth">‹</button>
        <strong>${escapeHtml(monthTitle)}</strong>
        <button type="button" class="btn btn-sm btn-secondary" id="calNextMonth">›</button>
      </div>
      <div class="calendar-grid" style="margin-bottom:6px;text-align:center;font-size:0.75rem;font-weight:700;color:var(--text-muted);">
        <div>Sun</div><div>Mon</div><div>Tue</div><div>Wed</div><div>Thu</div><div>Fri</div><div>Sat</div>
      </div>
      <div class="calendar-grid">${cells.join('')}</div>
    </div>
  `;
}

async function handlePrescriptionUpload(file) {
  prescriptionScanError = '';
  const formData = new FormData();
  formData.append('document', file);
  formData.append('sourceType', 'prescription_scan');

  const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
  showToast('Validating & scanning prescription...');
  try {
    const res = await apiRequest('/api/prescriptions/scan', {
      method: 'POST',
      body: formData,
      isFormData: true
    });
    const meds = (res.extractedMedicines || []).map((m) => ({
      ...m,
      verifyState: m.uncertain_fields?.length ? 'edit' : 'pending'
    }));
    pendingPrescriptionScan = { ...res, extractedMedicines: meds, previewUrl, fileName: file.name };
    await renderMedicationPage();
  } catch (err) {
    pendingPrescriptionScan = null;
    prescriptionScanError = err.message || "Invalid Image: Please upload a clear photo of a doctor's prescription";
    showToast(prescriptionScanError, 'error');
    await renderMedicationPage();
  }
}

async function handleMedicineScanUpload(file) {
  medicineScanError = '';
  const formData = new FormData();
  formData.append('image', file);

  const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
  showToast('Validating & reading medicine packaging...');
  try {
    const res = await apiRequest('/api/medicines/scan-package', {
      method: 'POST',
      body: formData,
      isFormData: true
    });
    pendingMedicineScan = { ...res, previewUrl, fileName: file.name };
    await renderMedicationPage();
  } catch (err) {
    pendingMedicineScan = null;
    medicineScanError = err.message || 'Invalid Image: Please upload a clear photo of a medicine strip, bottle, or packaging';
    showToast(medicineScanError, 'error');
    await renderMedicationPage();
  }
}

function renderActiveActionPanel(lang) {
  if (!activePanel) return '';

  if (activePanel === 'prescription') {
    const scan = pendingPrescriptionScan;
    const items = scan?.extractedMedicines || [];

    return `
      <div class="card card-soft">
        <div class="card-header">
          <h3 class="card-title"><i data-lucide="file-scan"></i> ${t('scanPrescription', lang)}</h3>
          <div style="display:flex;gap:8px;align-items:center;">
            <span class="badge badge-warning">Strict Medical Validation</span>
            <button type="button" class="btn btn-sm btn-ghost" data-close-panel>✕</button>
          </div>
        </div>
        <p class="muted-text" style="margin-bottom:14px;">
          Upload or capture a clear photo of a doctor's prescription. Non-medical photos (selfies, scenery, food, blank images) are rejected automatically.
        </p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
          <button type="button" class="btn btn-primary" id="presCamBtn"><i data-lucide="camera"></i> Capture Prescription</button>
          <label class="btn btn-secondary" style="cursor:pointer;">
            <i data-lucide="upload"></i> Upload Image / PDF
            <input type="file" id="presFileInput" accept="image/jpeg,image/png,image/webp,application/pdf" capture="environment" class="hidden" />
          </label>
          ${
            scan?.prescriptionId
              ? `<button type="button" class="btn btn-soft" id="rescanPresBtn"><i data-lucide="refresh-cw" style="width:15px;height:15px;"></i> Rescan &amp; Re-check</button>`
              : ''
          }
        </div>

        ${
          prescriptionScanError
            ? `<div class="alert-box alert-danger" role="alert" style="margin-bottom:14px;">
                 <i data-lucide="shield-alert" style="flex-shrink:0;"></i>
                 <span><strong>${escapeHtml(prescriptionScanError)}</strong></span>
               </div>`
            : ''
        }

        ${
          scan
            ? `
          <div class="split-asymmetric" style="margin-top:12px;">
            <div class="card">
              <h4 style="margin-bottom:10px;">Prescription Preview &amp; OCR Text</h4>
              ${scan.previewUrl ? `<img src="${scan.previewUrl}" alt="Prescription preview" style="width:100%;max-height:260px;object-fit:contain;border-radius:12px;border:1px solid var(--border-color);margin-bottom:12px;" />` : `<div class="alert-box alert-info">${escapeHtml(scan.fileName)}</div>`}
              ${scan.ocrNotice ? `<div class="alert-box alert-warning" style="margin-bottom:10px;">${escapeHtml(scan.ocrNotice)}</div>` : ''}
              <div class="form-group">
                <label class="form-label">Extracted OCR Text (Confidence: ${scan.ocrConfidence}%)</label>
                <textarea class="form-control" readonly>${escapeHtml(scan.ocrRawText || 'No readable text detected.')}</textarea>
              </div>
            </div>

            <div class="card">
              <div class="alert-box alert-warning" style="margin-bottom:16px;">
                <i data-lucide="alert-triangle" style="flex-shrink:0;"></i>
                <span><strong>Verify Extracted Medicine Details</strong> — Highlighted fields need verification before saving.</span>
              </div>
              <form id="confirmPresForm" class="form-grid">
                ${items
                  .map((m, idx) => {
                    const unc = m.uncertain_fields || [];
                    const vState = m.verifyState || 'pending';
                    const isLocked = vState === 'correct';
                    return `
                  <div class="verify-entry-card ${vState === 'correct' ? 'is-correct' : vState === 'edit' ? 'is-editing' : ''}">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;flex-wrap:wrap;">
                      <strong style="font-size:1rem;">Medicine Entry #${idx + 1}</strong>
                      <div style="display:flex;gap:8px;">
                        <button type="button" class="btn btn-pill ${vState === 'correct' ? 'btn-success active' : 'btn-secondary'}" data-entry-verify="${idx}" data-verify-mode="correct">
                          ✓ Correct
                        </button>
                        <button type="button" class="btn btn-pill ${vState === 'edit' ? 'btn-warning' : 'btn-secondary'}" data-entry-verify="${idx}" data-verify-mode="edit">
                          ✎ Wrong / Edit
                        </button>
                      </div>
                    </div>
                    <div class="form-grid">
                      <div class="form-group">
                        <label class="form-label">Medicine Name *</label>
                        <input class="form-control ${unc.includes('medicine_name') ? 'field-uncertain' : ''}" name="medicineName_${idx}" value="${escapeHtml(m.medicine_name)}" ${isLocked ? 'readonly' : ''} required />
                      </div>
                      <div class="form-group">
                        <label class="form-label">Brand</label>
                        <input class="form-control ${unc.includes('brand') ? 'field-uncertain' : ''}" name="brand_${idx}" value="${escapeHtml(m.brand)}" ${isLocked ? 'readonly' : ''} />
                      </div>
                      <div class="form-group">
                        <label class="form-label">Strength</label>
                        <input class="form-control ${unc.includes('strength') ? 'field-uncertain' : ''}" name="strength_${idx}" value="${escapeHtml(m.strength)}" ${isLocked ? 'readonly' : ''} />
                      </div>
                      <div class="form-group">
                        <label class="form-label">Dosage *</label>
                        <input class="form-control ${unc.includes('dosage') ? 'field-uncertain' : ''}" name="dosage_${idx}" value="${escapeHtml(m.dosage)}" ${isLocked ? 'readonly' : ''} required />
                      </div>
                      <div class="form-group">
                        <label class="form-label">Frequency *</label>
                        <input class="form-control ${unc.includes('frequency') || unc.includes('frequency_and_timings') ? 'field-uncertain' : ''}" name="frequency_${idx}" value="${escapeHtml(m.frequency)}" ${isLocked ? 'readonly' : ''} required />
                      </div>
                      <div class="form-group">
                        <label class="form-label">Food Instruction</label>
                        <select class="form-control" name="foodInstruction_${idx}" ${isLocked ? 'disabled' : ''}>
                          ${['After Food', 'Before Food', 'With Food', 'Empty Stomach']
                            .map((f) => `<option value="${f}" ${m.food_instruction === f ? 'selected' : ''}>${f}</option>`)
                            .join('')}
                        </select>
                      </div>
                      <div class="form-group">
                        <label class="form-label">Morning Timing (12h AM/PM)</label>
                        ${renderTime12PickerHtml({
                          namePrefix: `morningTiming_${idx}`,
                          value: m.morning_timing,
                          defaultAmPm: 'AM',
                          disabled: isLocked,
                          uncertain: unc.includes('frequency_and_timings') || unc.includes('timings')
                        })}
                      </div>
                      <div class="form-group">
                        <label class="form-label">Afternoon Timing (12h AM/PM)</label>
                        ${renderTime12PickerHtml({
                          namePrefix: `afternoonTiming_${idx}`,
                          value: m.afternoon_timing,
                          defaultAmPm: 'PM',
                          disabled: isLocked
                        })}
                      </div>
                      <div class="form-group">
                        <label class="form-label">Night Timing (12h AM/PM)</label>
                        ${renderTime12PickerHtml({
                          namePrefix: `nightTiming_${idx}`,
                          value: m.night_timing,
                          defaultAmPm: 'PM',
                          disabled: isLocked
                        })}
                      </div>
                      <div class="form-group">
                        <label class="form-label">Duration (days)</label>
                        <input type="number" class="form-control ${unc.includes('duration_days') ? 'field-uncertain' : ''}" name="durationDays_${idx}" value="${escapeHtml(m.duration_days)}" min="1" ${isLocked ? 'readonly' : ''} />
                      </div>
                      <div class="form-group">
                        <label class="form-label">Start Date (dd-mm-yyyy) *</label>
                        <input type="text" class="form-control" name="startDate_${idx}" value="${escapeHtml(isoToDDMMYYYY(m.start_date))}" placeholder="dd-mm-yyyy" pattern="\\d{2}-\\d{2}-\\d{4}" ${isLocked ? 'readonly' : ''} required />
                      </div>
                      <div class="form-group">
                        <label class="form-label">End Date (dd-mm-yyyy)</label>
                        <input type="text" class="form-control" name="endDate_${idx}" value="${escapeHtml(isoToDDMMYYYY(m.end_date))}" placeholder="dd-mm-yyyy" ${isLocked ? 'readonly' : ''} />
                      </div>
                      <div class="form-group full-width">
                        <label class="form-label">Doctor Instructions</label>
                        <input class="form-control" name="doctorInstructions_${idx}" value="${escapeHtml(m.doctor_instructions)}" ${isLocked ? 'readonly' : ''} />
                      </div>
                    </div>
                  </div>`;
                  })
                  .join('')}
                <div class="form-group full-width">
                  <button type="submit" class="btn btn-primary btn-lg">
                    <i data-lucide="check-circle"></i> Verify &amp; Save Directly to Schedule
                  </button>
                </div>
              </form>
            </div>
          </div>`
            : ''
        }
      </div>
    `;
  }

  if (activePanel === 'medicine') {
    const scan = pendingMedicineScan;
    const ext = scan?.extracted;
    const unc = ext?.uncertainFields || [];

    return `
      <div class="card card-blush">
        <div class="card-header">
          <h3 class="card-title"><i data-lucide="scan-line"></i> ${t('scanMedicine', lang)} Packaging</h3>
          <div style="display:flex;gap:8px;align-items:center;">
            <span class="badge badge-warning">Direct Auto-Fill &amp; Save</span>
            <button type="button" class="btn btn-sm btn-ghost" data-close-panel>✕</button>
          </div>
        </div>
        <div class="alert-box alert-warning" style="margin-bottom:14px;">
          <strong>Safety Notice:</strong> Upload a clear photo of a tablet strip, blister pack, bottle, or medicine box. Non-medicine photos are rejected automatically. Highlighted amber fields were auto-inferred—please verify before saving.
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
          <button type="button" class="btn btn-primary" id="medScanCamBtn"><i data-lucide="camera"></i> Capture Medicine Label</button>
          <label class="btn btn-secondary" style="cursor:pointer;">
            <i data-lucide="upload"></i> Upload Packaging Photo
            <input type="file" id="medScanFileInput" accept="image/jpeg,image/png,image/webp" capture="environment" class="hidden" />
          </label>
        </div>

        ${
          medicineScanError
            ? `<div class="alert-box alert-danger" role="alert" style="margin-bottom:14px;">
                 <i data-lucide="shield-alert" style="flex-shrink:0;"></i>
                 <span><strong>${escapeHtml(medicineScanError)}</strong></span>
               </div>`
            : ''
        }

        ${
          scan && ext
            ? `
          <div class="split-asymmetric">
            <div class="card">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                <strong>Saved Medicine Image</strong>
                <span class="badge badge-taken">Verified Packaging</span>
              </div>
              <img src="${escapeHtml(scan.imageUrl || scan.previewUrl)}" alt="Medicine package" style="width:100%;max-height:240px;object-fit:contain;border-radius:14px;border:1px solid var(--border-color);margin-bottom:12px;" />
              <div class="form-group">
                <label class="form-label">Visible Label Text (OCR ${scan.ocrConfidence}%)</label>
                <textarea class="form-control" readonly>${escapeHtml(scan.ocrRawText || '')}</textarea>
              </div>
            </div>

            <div class="card">
              <div class="alert-box alert-warning" style="margin-bottom:14px;">
                <i data-lucide="sparkles" style="flex-shrink:0;"></i>
                <span><strong>Extracted Details Verification Card</strong> — Review auto-filled fields and save directly to schedule.</span>
              </div>
              <form id="pkgDirectSaveForm" class="form-grid">
                <input type="hidden" id="pkgImageUrl" value="${escapeHtml(scan.imageUrl || '')}" />
                <div class="form-group">
                  <label class="form-label" for="pkgMedName">Medicine Name *</label>
                  <input class="form-control ${unc.includes('medicine_name') ? 'field-uncertain' : ''}" id="pkgMedName" required value="${escapeHtml(ext.medicineName)}" />
                </div>
                <div class="form-group">
                  <label class="form-label" for="pkgMedBrand">Brand *</label>
                  <input class="form-control ${unc.includes('brand') ? 'field-uncertain' : ''}" id="pkgMedBrand" required value="${escapeHtml(ext.brand)}" />
                </div>
                <div class="form-group">
                  <label class="form-label" for="pkgMedStrength">Strength *</label>
                  <input class="form-control ${unc.includes('strength') ? 'field-uncertain' : ''}" id="pkgMedStrength" required value="${escapeHtml(ext.strength)}" />
                </div>
                <div class="form-group">
                  <label class="form-label" for="pkgMedDosage">Dosage *</label>
                  <input class="form-control ${unc.includes('dosage') ? 'field-uncertain' : ''}" id="pkgMedDosage" required value="${escapeHtml(ext.dosage || '1 Tablet')}" />
                </div>
                <div class="form-group">
                  <label class="form-label" for="pkgMedFrequency">Frequency *</label>
                  <select class="form-control ${unc.includes('frequency') ? 'field-uncertain' : ''}" id="pkgMedFrequency">
                    ${['Once Daily', 'Twice Daily', 'Thrice Daily', 'As Directed']
                      .map((f) => `<option value="${f}" ${(ext.frequency || 'Once Daily') === f ? 'selected' : ''}>${f}</option>`)
                      .join('')}
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label" for="pkgMedFood">Food Instruction *</label>
                  <select class="form-control" id="pkgMedFood">
                    ${['After Food', 'Before Food', 'With Food', 'Empty Stomach', 'Anytime']
                      .map((f) => `<option value="${f}" ${(ext.foodInstruction || 'After Food') === f ? 'selected' : ''}>${f}</option>`)
                      .join('')}
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">Morning Timing (12h AM/PM)</label>
                  ${renderTime12PickerHtml({
                    idPrefix: 'pkgMedMorning',
                    value: ext.morningTiming || '',
                    defaultAmPm: 'AM',
                    uncertain: unc.includes('timings')
                  })}
                </div>
                <div class="form-group">
                  <label class="form-label">Afternoon Timing (12h AM/PM)</label>
                  ${renderTime12PickerHtml({
                    idPrefix: 'pkgMedAfternoon',
                    value: ext.afternoonTiming || '',
                    defaultAmPm: 'PM'
                  })}
                </div>
                <div class="form-group">
                  <label class="form-label">Night Timing (12h AM/PM)</label>
                  ${renderTime12PickerHtml({
                    idPrefix: 'pkgMedNight',
                    value: ext.nightTiming || '',
                    defaultAmPm: 'PM'
                  })}
                </div>
                <div class="form-group">
                  <label class="form-label" for="pkgMedDuration">Duration (days) *</label>
                  <input type="number" min="1" class="form-control ${unc.includes('duration_days') ? 'field-uncertain' : ''}" id="pkgMedDuration" required value="${escapeHtml(ext.durationDays || 5)}" />
                </div>
                <div class="form-group">
                  <label class="form-label" for="pkgMedStartDate">Start Date (dd-mm-yyyy) *</label>
                  <input type="text" class="form-control" id="pkgMedStartDate" required value="${escapeHtml(isoToDDMMYYYY(ext.startDate || getISTNowParts().isoDate))}" placeholder="dd-mm-yyyy" />
                </div>
                <div class="form-group">
                  <label class="form-label" for="pkgMedEndDate">End Date (dd-mm-yyyy) *</label>
                  <input type="text" class="form-control" id="pkgMedEndDate" required value="${escapeHtml(isoToDDMMYYYY(ext.endDate || ''))}" placeholder="dd-mm-yyyy" />
                </div>
                <div class="form-group full-width">
                  <label class="form-label" for="pkgMedUses">Uses</label>
                  <textarea class="form-control" id="pkgMedUses" style="min-height:56px;">${escapeHtml(ext.uses)}</textarea>
                </div>
                <div class="form-group full-width">
                  <label class="form-label" for="pkgMedFoodInfo">Food-Related Info</label>
                  <input class="form-control" id="pkgMedFoodInfo" value="${escapeHtml(ext.foodInfo)}" />
                </div>
                <div class="form-group">
                  <label class="form-label" for="pkgMedSideEffects">Common Side Effects</label>
                  <textarea class="form-control" id="pkgMedSideEffects" style="min-height:56px;">${escapeHtml(ext.commonSideEffects)}</textarea>
                </div>
                <div class="form-group">
                  <label class="form-label" for="pkgMedPrecautions">Important Precautions</label>
                  <textarea class="form-control" id="pkgMedPrecautions" style="min-height:56px;">${escapeHtml(ext.importantPrecautions)}</textarea>
                </div>
                <div class="form-group full-width">
                  <label class="form-label" for="pkgMedInstructions">Doctor Instructions</label>
                  <input class="form-control" id="pkgMedInstructions" value="${escapeHtml(ext.doctorInstructions || '')}" />
                </div>
                <div class="form-group full-width">
                  <button type="submit" class="btn btn-primary btn-lg" id="saveScannedPkgDirectBtn">
                    <i data-lucide="check-circle"></i> Verify &amp; Save Directly to Schedule
                  </button>
                </div>
              </form>
            </div>
          </div>`
            : ''
        }
      </div>
    `;
  }

  // Manual Medicine Entry (strictly separate tab/mode)
  const editing = editingScheduleId ? schedulesCache.find((s) => s.id === editingScheduleId) : null;
  const today = getISTNowParts().isoDate;
  const currentImgUrl = editing?.image_url || '';

  return `
    <div class="card">
      <div class="card-header">
        <h3 class="card-title"><i data-lucide="clipboard-plus"></i> ${editing ? 'Edit Medicine Schedule' : t('manualEntry', lang)}</h3>
        <button type="button" class="btn btn-sm btn-ghost" data-close-panel>✕</button>
      </div>
      ${
        currentImgUrl
          ? `<div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;padding:10px 14px;border-radius:12px;background:var(--bg-surface-soft);border:1px solid var(--border-color);">
               <img src="${escapeHtml(currentImgUrl)}" alt="Medicine photo" style="width:52px;height:52px;border-radius:10px;object-fit:cover;" />
               <span class="muted-text">Scanned medicine photo attached — will display on Medicine Info &amp; Full-Screen Alarm.</span>
             </div>`
          : ''
      }
      <form id="manualMedForm" class="form-grid">
        <input type="hidden" id="medImageUrl" value="${escapeHtml(currentImgUrl)}" />
        <div class="form-group">
          <label class="form-label" for="medName">Medicine Name *</label>
          <input class="form-control" id="medName" required value="${escapeHtml(editing?.medicine_name || '')}" placeholder="e.g., Metformin" />
        </div>
        <div class="form-group">
          <label class="form-label" for="medBrand">Brand</label>
          <input class="form-control" id="medBrand" value="${escapeHtml(editing?.brand || '')}" placeholder="e.g., Glycomet" />
        </div>
        <div class="form-group">
          <label class="form-label" for="medStrength">Strength</label>
          <input class="form-control" id="medStrength" value="${escapeHtml(editing?.strength || '')}" placeholder="e.g., 500 mg" />
        </div>
        <div class="form-group">
          <label class="form-label" for="medDosage">Dosage *</label>
          <input class="form-control" id="medDosage" required value="${escapeHtml(editing?.dosage || '')}" placeholder="e.g., 1 tablet" />
        </div>
        <div class="form-group">
          <label class="form-label" for="medFrequency">Frequency *</label>
          <select class="form-control" id="medFrequency">
            ${['Once Daily', 'Twice Daily', 'Thrice Daily', 'As Directed']
              .map((f) => `<option value="${f}" ${(editing?.frequency || 'Once Daily') === f ? 'selected' : ''}>${f}</option>`)
              .join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="medFood">Food Timing *</label>
          <select class="form-control" id="medFood">
            ${['After Food', 'Before Food', 'With Food', 'Empty Stomach', 'Anytime']
              .map((f) => `<option value="${f}" ${(editing?.food_instruction || 'After Food') === f ? 'selected' : ''}>${f}</option>`)
              .join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Morning Timing (12h AM/PM)</label>
          ${renderTime12PickerHtml({
            idPrefix: 'medMorning',
            value: editing?.morning_timing ? String(editing.morning_timing).slice(0, 5) : '',
            defaultAmPm: 'AM'
          })}
        </div>
        <div class="form-group">
          <label class="form-label">Afternoon Timing (12h AM/PM)</label>
          ${renderTime12PickerHtml({
            idPrefix: 'medAfternoon',
            value: editing?.afternoon_timing ? String(editing.afternoon_timing).slice(0, 5) : '',
            defaultAmPm: 'PM'
          })}
        </div>
        <div class="form-group">
          <label class="form-label">Night Timing (12h AM/PM)</label>
          ${renderTime12PickerHtml({
            idPrefix: 'medNight',
            value: editing?.night_timing ? String(editing.night_timing).slice(0, 5) : '',
            defaultAmPm: 'PM'
          })}
        </div>
        <div class="form-group">
          <label class="form-label" for="medDuration">Duration (days)</label>
          <input type="number" class="form-control" id="medDuration" min="1" value="${escapeHtml(editing?.duration_days || '')}" placeholder="e.g., 30" />
        </div>
        <div class="form-group">
          <label class="form-label" for="medStartDate">Start Date *</label>
          <input type="date" class="form-control" id="medStartDate" required value="${escapeHtml(editing?.start_date || today)}" />
        </div>
        <div class="form-group">
          <label class="form-label" for="medEndDate">End Date</label>
          <input type="date" class="form-control" id="medEndDate" value="${escapeHtml(editing?.end_date || '')}" />
        </div>
        <div class="form-group full-width">
          <label class="form-label" for="medInstructions">Additional Doctor Instructions</label>
          <textarea class="form-control" id="medInstructions" placeholder="e.g., Take with full glass of water">${escapeHtml(editing?.doctor_instructions || '')}</textarea>
        </div>
        <div class="form-group full-width">
          <button type="submit" class="btn btn-primary btn-lg">
            <i data-lucide="save"></i> ${editing ? 'Update Schedule' : 'Save Medication Schedule'}
          </button>
        </div>
      </form>
    </div>
  `;
}

function renderGroupedSlot(slotName, doses, mealsByType, lang) {
  const mealMap = { morning: 'breakfast', afternoon: 'lunch', night: 'dinner' };
  const mealType = mealMap[slotName];
  const mealRow = mealsByType[mealType];

  const rowsHtml = doses.length
    ? doses
        .map(
          (d, idx) => `
        <div class="inner-row-card" style="flex-direction:column;align-items:stretch;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
              ${
                d.image_url
                  ? `<img src="${escapeHtml(d.image_url)}" alt="${escapeHtml(d.medicine_name)}" style="width:40px;height:40px;border-radius:10px;object-fit:cover;border:1px solid var(--border-color);" />`
                  : ''
              }
              <span class="time-pill">${escapeHtml(formatTime12(d.scheduled_time))} IST</span>
              <div>
                <div class="dose-title-serif">${escapeHtml(d.medicine_name)} ${d.strength ? `<span class="muted-text">${escapeHtml(d.strength)}</span>` : ''}</div>
                <div class="dose-meta">${escapeHtml(d.dosage)} • ${escapeHtml(translateFoodInstruction(d.food_instruction, lang))}</div>
              </div>
            </div>
            <div class="dose-actions">
              ${
                d.status === 'Taken'
                  ? `<span class="badge badge-taken">✓ ${t('statusTaken', lang)}</span>
                     <button type="button" class="btn btn-pill btn-secondary" data-dose-id="${d.id}" data-dose-action="undo">↺ ${t('btnUndo', lang)}</button>`
                  : d.status === 'Skipped' || d.status === 'Missed'
                  ? `<span class="badge ${d.status === 'Skipped' ? 'badge-skipped' : 'badge-missed'}">${escapeHtml(translateStatus(d.status, lang))}</span>
                     <button type="button" class="btn btn-pill btn-success" data-dose-id="${d.id}" data-dose-action="taken">✓ ${t('btnTaken', lang)}</button>
                     <button type="button" class="btn btn-pill btn-secondary" data-dose-id="${d.id}" data-dose-action="undo">↺ ${t('btnUndo', lang)}</button>`
                  : `<button type="button" class="btn btn-pill btn-success" data-dose-id="${d.id}" data-dose-action="taken">✓ ${t('btnTaken', lang)}</button>
                     <button type="button" class="btn btn-pill btn-secondary" data-dose-id="${d.id}" data-dose-action="skip">${t('btnSkip', lang)}</button>`
              }
              <a href="/medicine-information.html?med=${encodeURIComponent(d.medicine_info_id || d.medicine_name)}" class="btn btn-pill btn-secondary">Info</a>
              <button type="button" class="btn btn-pill btn-secondary" data-edit-sched="${d.schedule_id}">Edit</button>
              <button type="button" class="btn btn-pill btn-danger" data-del-sched="${d.schedule_id}">Delete</button>
            </div>
          </div>
          ${
            idx === doses.length - 1 && mealRow && d.food_instruction !== 'Anytime'
              ? `<div class="inline-meal-strip">
                  <span class="muted-text"><i data-lucide="utensils" style="width:13px;height:13px;vertical-align:-2px;"></i> ${escapeHtml(translateMealName(mealType, lang))}: ${t('mealPromptAsk', lang)}</span>
                  <div style="display:flex;gap:6px;">
                    <button type="button" class="btn btn-pill ${mealRow.status === 'Yes' ? 'btn-success active' : 'btn-secondary'}" data-meal-type="${mealType}" data-meal-status="Yes">✓ ${t('btnYes', lang)}</button>
                    <button type="button" class="btn btn-pill ${mealRow.status === 'No' ? 'btn-danger active' : 'btn-secondary'}" data-meal-type="${mealType}" data-meal-status="No">✕ ${t('btnNo', lang)}</button>
                  </div>
                </div>`
              : ''
          }
        </div>`
        )
        .join('')
    : `<div class="muted-text" style="padding:4px 0;">No doses scheduled in ${slotName}.</div>`;

  const title = slotName.charAt(0).toUpperCase() + slotName.slice(1);
  return `
    <div style="padding:16px;border-radius:16px;background:var(--bg-surface-soft);border:1px solid var(--border-color);margin-bottom:14px;">
      <div style="font-weight:700;font-size:0.9rem;color:var(--text-secondary);margin-bottom:12px;">${title} (${doses.length})</div>
      <div class="dose-list">${rowsHtml}</div>
    </div>
  `;
}

async function renderMedicationPage() {
  const container = document.getElementById('pageContent');
  const { lang } = getState();

  try {
    const [data, mealsRes, reportsRes] = await Promise.all([
      apiRequest(`/api/medications?date=${encodeURIComponent(selectedDate)}`),
      apiRequest(`/api/meals?date=${encodeURIComponent(selectedDate)}`),
      apiRequest('/api/reports').catch(() => ({ reports: [] }))
    ]);
    schedulesCache = data.schedules || [];
    reportsCache = reportsRes.reports || [];
    const dailyDoses = data.dailyDoses || [];
    const mealsByType = {};
    (mealsRes.todayMeals || []).forEach((m) => {
      mealsByType[m.meal_type] = m;
    });

    const morningDoses = dailyDoses.filter((d) => d.dose_slot === 'morning');
    const afternoonDoses = dailyDoses.filter((d) => d.dose_slot === 'afternoon');
    const nightDoses = dailyDoses.filter((d) => d.dose_slot === 'night' || d.dose_slot === 'custom');

    const dateLabel = new Date(`${selectedDate}T00:00:00`).toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'short',
      day: 'numeric'
    });

    container.innerHTML = `
      <!-- Header Banner -->
      <section class="welcome-banner">
        <div>
          <h1>${t('navMedication', lang)}</h1>
          <p class="welcome-subtitle">Scan prescriptions with clinical validation, scan tablet packaging, or enter schedules manually.</p>
        </div>
        <a href="/medicine-information.html" class="btn btn-pill btn-secondary">
          <i data-lucide="book-open-check" style="width:15px;height:15px;"></i> ${t('navMedicineInfo', lang)}
        </a>
      </section>

      <!-- 3 Input Modes -->
      <section class="grid-3">
        <div class="card" style="display:flex;flex-direction:column;justify-content:space-between;gap:14px;">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
              <span class="section-icon-badge" style="background:var(--bg-badge);color:var(--primary);"><i data-lucide="file-scan"></i></span>
              <span class="badge badge-neutral">OCR / Vision Guard</span>
            </div>
            <img src="/assets/images/widget-prescription.jpg" alt="Scan Prescription" style="width:100%;height:96px;object-fit:cover;border-radius:12px;margin-bottom:12px;border:1px solid var(--border-color);" />
            <h3 style="font-size:1.05rem;margin-bottom:6px;">1. ${t('scanPrescription', lang)}</h3>
            <p class="muted-text">Auto-extracts all medicines, timings, and durations with amber verification highlights.</p>
          </div>
          <button type="button" class="btn btn-primary" data-panel-btn="prescription" style="width:100%;">
            <i data-lucide="camera" style="width:15px;height:15px;"></i> ${t('scanPrescription', lang)}
          </button>
        </div>

        <div class="card" style="display:flex;flex-direction:column;justify-content:space-between;gap:14px;">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
              <span class="section-icon-badge" style="background:var(--accent-soft);color:var(--accent);"><i data-lucide="scan-line"></i></span>
              <span class="badge badge-warning">Saves Photo for Alarm</span>
            </div>
            <h3 style="font-size:1.05rem;margin-bottom:6px;">2. ${t('scanMedicine', lang)} Packaging</h3>
            <p class="muted-text">Upload tablet strip or bottle photo to extract details and display its photo on your tablet alarm.</p>
          </div>
          <button type="button" class="btn btn-soft" data-panel-btn="medicine" style="width:100%;">
            <i data-lucide="scan-line" style="width:15px;height:15px;"></i> ${t('scanMedicine', lang)} Packaging
          </button>
        </div>

        <div class="card" style="display:flex;flex-direction:column;justify-content:space-between;gap:14px;">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
              <span class="section-icon-badge" style="background:var(--success-soft);color:var(--success);"><i data-lucide="clipboard-plus"></i></span>
              <span class="badge badge-taken">Manual Entry</span>
            </div>
            <h3 style="font-size:1.05rem;margin-bottom:6px;">3. ${t('manualEntry', lang)}</h3>
            <p class="muted-text">Clean spacious form for medicine name, dosage, strength, frequency, dates, and food instructions.</p>
          </div>
          <button type="button" class="btn btn-secondary" data-panel-btn="manual" style="width:100%;">
            + ${t('manualEntry', lang)}
          </button>
        </div>
      </section>

      ${activePanel ? `<section>${renderActiveActionPanel(lang)}</section>` : ''}

      <!-- Daily Schedule Timeline & Calendar View -->
      <section class="card">
        <div class="card-header">
          <h3 class="card-title">
            <span class="section-icon-badge" style="background:var(--bg-badge);color:var(--primary);"><i data-lucide="calendar-days"></i></span>
            <span>${t('dailyTimeline', lang)} &amp; ${t('calendarView', lang)}</span>
          </h3>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="badge badge-neutral">${escapeHtml(dateLabel)}</span>
            <button type="button" class="btn btn-pill btn-secondary" id="toggleMonthCalBtn">
              ${showFullMonthCalendar ? 'Hide Month Calendar' : 'Full Calendar View'}
            </button>
          </div>
        </div>

        ${renderWeekStripHtml()}
        ${showFullMonthCalendar ? renderFullMonthCalendarHtml(schedulesCache) : ''}

        ${renderGroupedSlot('morning', morningDoses, mealsByType, lang)}
        ${renderGroupedSlot('afternoon', afternoonDoses, mealsByType, lang)}
        ${renderGroupedSlot('night', nightDoses, mealsByType, lang)}
      </section>

      <!-- Medical Checkup Reports Vault -->
      <section class="card card-ice" id="reportsVault">
        <div class="card-header">
          <h3 class="card-title">
            <span class="section-icon-badge" style="background:var(--bg-surface);color:var(--info);"><i data-lucide="folder-heart"></i></span>
            <span>Medical Checkup Reports Vault</span>
          </h3>
          <span class="badge badge-neutral">${reportsCache.length} Saved Reports</span>
        </div>

        <div style="margin-bottom:18px;padding:16px;border-radius:14px;background:var(--bg-surface);border:1px solid var(--border-color);">
          ${
            !pendingReportDraft
              ? `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
                <div>
                  <strong style="font-size:0.94rem;">Upload Checkup Report (Auto-Fill via OCR)</strong>
                  <div class="muted-text" style="font-size:0.8rem;">Select a lab report, scan, or PDF to automatically extract title, date, hospital/lab &amp; key findings before confirming.</div>
                </div>
                <label class="btn btn-primary" style="cursor:pointer;">
                  <i data-lucide="upload" style="width:15px;height:15px;"></i>
                  <span>${reportExtracting ? 'Extracting Report Details...' : 'Upload Checkup File (PDF/JPG/PNG)'}</span>
                  <input type="file" id="repFileInput" class="hidden" accept=".pdf,.jpg,.jpeg,.png,.webp" ${reportExtracting ? 'disabled' : ''} />
                </label>
              </div>
              `
              : `
              <div class="alert-box alert-warning" style="margin-bottom:14px;">
                <strong>Please confirm if the extracted report details below are accurate</strong>
                <div style="font-size:0.8rem;margin-top:4px;">
                  File: <strong>${escapeHtml(pendingReportDraft.originalName)}</strong>
                  ${pendingReportDraft.ocrNotice ? ` • ${escapeHtml(pendingReportDraft.ocrNotice)}` : ''}
                </div>
              </div>
              <form id="confirmReportForm" class="form-grid">
                <div class="form-group">
                  <label class="form-label" for="repTitle">Report / Test Title *</label>
                  <input id="repTitle" class="form-control" required value="${escapeHtml(pendingReportDraft.extracted?.title || '')}" />
                </div>
                <div class="form-group">
                  <label class="form-label" for="repType">Category</label>
                  <select id="repType" class="form-control">
                    ${['Lab Report', 'Imaging / X-Ray / MRI', 'Cardiac / ECG', 'Discharge Summary', 'Doctor Checkup Note']
                      .map((opt) => `<option value="${opt}" ${pendingReportDraft.extracted?.reportType === opt ? 'selected' : ''}>${opt}</option>`)
                      .join('')}
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label" for="repDate">Checkup Date</label>
                  <input type="date" id="repDate" class="form-control" value="${escapeHtml(pendingReportDraft.extracted?.reportDate || getISTNowParts().isoDate)}" />
                </div>
                <div class="form-group">
                  <label class="form-label" for="repDoctorLab">Hospital / Lab Name</label>
                  <input id="repDoctorLab" class="form-control" value="${escapeHtml(pendingReportDraft.extracted?.doctorOrLab || '')}" placeholder="e.g., Apollo Diagnostics / Dr. Rao" />
                </div>
                <div class="form-group full-width">
                  <label class="form-label" for="repKeyFindings">Key Findings / Values</label>
                  <textarea id="repKeyFindings" class="form-control" rows="2" placeholder="Verify or edit extracted readings...">${escapeHtml(pendingReportDraft.extracted?.keyFindings || '')}</textarea>
                </div>
                <div class="form-group full-width" style="display:flex;justify-content:flex-end;gap:10px;">
                  <button type="button" class="btn btn-secondary" id="cancelReportExtractBtn">Cancel / Upload Different File</button>
                  <button type="submit" class="btn btn-success">
                    <i data-lucide="check-circle-2" style="width:15px;height:15px;"></i> Confirm &amp; Save Report
                  </button>
                </div>
              </form>
              `
          }
        </div>

        <div class="dose-list">
          ${
            reportsCache.length
              ? reportsCache
                  .map(
                    (rep) => `
                  <div class="report-card-row">
                    <div style="min-width:0;flex:1;">
                      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                        <span class="badge badge-neutral">${escapeHtml(rep.report_type || 'Report')}</span>
                        <strong style="font-size:0.95rem;">${escapeHtml(rep.title)}</strong>
                      </div>
                      <div class="muted-text" style="font-size:0.78rem;margin-top:4px;">
                        Date: ${escapeHtml(rep.report_date || '-')} ${rep.doctor_or_lab ? `• ${escapeHtml(rep.doctor_or_lab)}` : ''} • ${escapeHtml(rep.file_name)}
                      </div>
                      ${rep.notes ? `<div style="font-size:0.8rem;margin-top:4px;color:var(--text-secondary);"><strong>Findings:</strong> ${escapeHtml(rep.notes)}</div>` : ''}
                    </div>
                    <div style="display:flex;gap:8px;flex-wrap:wrap;">
                      <button type="button" class="btn btn-pill btn-soft" data-view-report="${rep.id}">
                        <i data-lucide="eye" style="width:14px;height:14px;"></i> Preview
                      </button>
                      <button type="button" class="btn btn-pill btn-danger" data-del-report="${rep.id}">Delete</button>
                    </div>
                  </div>`
                  )
                  .join('')
              : `<div class="alert-box alert-info">No medical checkup reports uploaded yet. Upload blood tests, scans, or checkup PDFs above to extract details and save them securely.</div>`
          }
        </div>
      </section>
    `;

    renderIcons();

    container.querySelectorAll('[data-panel-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.getAttribute('data-panel-btn');
        activePanel = activePanel === next && !editingScheduleId ? null : next;
        if (next === 'manual') editingScheduleId = null;
        renderMedicationPage();
      });
    });

    container.querySelectorAll('[data-close-panel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activePanel = null;
        editingScheduleId = null;
        renderMedicationPage();
      });
    });

    container.querySelector('#toggleMonthCalBtn')?.addEventListener('click', () => {
      showFullMonthCalendar = !showFullMonthCalendar;
      renderMedicationPage();
    });

    container.querySelector('#calPrevMonth')?.addEventListener('click', () => {
      calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1);
      renderMedicationPage();
    });
    container.querySelector('#calNextMonth')?.addEventListener('click', () => {
      calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1);
      renderMedicationPage();
    });
    container.querySelectorAll('[data-cal-date]').forEach((el) => {
      el.addEventListener('click', () => {
        selectedDate = el.getAttribute('data-cal-date');
        renderMedicationPage();
      });
    });

    // Prescription Scan, Rescan & Entry Verification
    container.querySelector('#presCamBtn')?.addEventListener('click', () => openCameraModal(handlePrescriptionUpload));
    container.querySelector('#presFileInput')?.addEventListener('change', (e) => {
      if (e.target.files?.[0]) handlePrescriptionUpload(e.target.files[0]);
    });

    container.querySelector('#rescanPresBtn')?.addEventListener('click', async () => {
      if (!pendingPrescriptionScan?.prescriptionId) return;
      showToast('Re-scanning prescription...');
      try {
        const res = await apiRequest(`/api/prescriptions/${pendingPrescriptionScan.prescriptionId}/rescan`, {
          method: 'POST'
        });
        const meds = (res.extractedMedicines || []).map((m) => ({
          ...m,
          verifyState: m.uncertain_fields?.length ? 'edit' : 'pending'
        }));
        pendingPrescriptionScan = {
          ...pendingPrescriptionScan,
          ...res,
          extractedMedicines: meds
        };
        showToast('Rescan complete.');
        await renderMedicationPage();
      } catch (err) {
        prescriptionScanError = err.message;
        showToast(err.message, 'error');
        await renderMedicationPage();
      }
    });

    container.querySelectorAll('[data-entry-verify]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-entry-verify'));
        const mode = btn.getAttribute('data-verify-mode');
        if (pendingPrescriptionScan?.extractedMedicines?.[idx]) {
          // Sync form values into cache before re-rendering
          const form = document.getElementById('confirmPresForm');
          if (form) {
            pendingPrescriptionScan.extractedMedicines.forEach((entry, i) => {
              entry.medicine_name = form[`medicineName_${i}`]?.value ?? entry.medicine_name;
              entry.brand = form[`brand_${i}`]?.value ?? entry.brand;
              entry.strength = form[`strength_${i}`]?.value ?? entry.strength;
              entry.dosage = form[`dosage_${i}`]?.value ?? entry.dosage;
              entry.frequency = form[`frequency_${i}`]?.value ?? entry.frequency;
              entry.food_instruction = form[`foodInstruction_${i}`]?.value ?? entry.food_instruction;
              entry.morning_timing = readTime12PickerByForm(form, `morningTiming_${i}`) || '';
              entry.afternoon_timing = readTime12PickerByForm(form, `afternoonTiming_${i}`) || '';
              entry.night_timing = readTime12PickerByForm(form, `nightTiming_${i}`) || '';
              entry.duration_days = form[`durationDays_${i}`]?.value ?? entry.duration_days;
              entry.start_date = ddmmyyyyToISO(form[`startDate_${i}`]?.value) || entry.start_date;
              entry.end_date = ddmmyyyyToISO(form[`endDate_${i}`]?.value) || entry.end_date;
              entry.doctor_instructions = form[`doctorInstructions_${i}`]?.value ?? entry.doctor_instructions;
            });
          }
          pendingPrescriptionScan.extractedMedicines[idx].verifyState = mode;
          renderMedicationPage();
        }
      });
    });

    container.querySelector('#confirmPresForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.target;
      const count = pendingPrescriptionScan?.extractedMedicines?.length || 0;
      const medicines = [];
      for (let i = 0; i < count; i++) {
        const startISO = ddmmyyyyToISO(form[`startDate_${i}`].value);
        const endISO = ddmmyyyyToISO(form[`endDate_${i}`].value);
        if (!startISO) {
          showToast(`Entry #${i + 1}: Please enter Start Date in dd-mm-yyyy format.`, 'error');
          return;
        }
        medicines.push({
          medicineName: form[`medicineName_${i}`].value.trim(),
          brand: form[`brand_${i}`].value.trim(),
          strength: form[`strength_${i}`].value.trim(),
          dosage: form[`dosage_${i}`].value.trim(),
          frequency: form[`frequency_${i}`].value.trim(),
          foodInstruction: form[`foodInstruction_${i}`].value,
          morningTiming: readTime12PickerByForm(form, `morningTiming_${i}`),
          afternoonTiming: readTime12PickerByForm(form, `afternoonTiming_${i}`),
          nightTiming: readTime12PickerByForm(form, `nightTiming_${i}`),
          durationDays: form[`durationDays_${i}`].value || null,
          startDate: startISO,
          endDate: endISO || null,
          doctorInstructions: form[`doctorInstructions_${i}`].value.trim()
        });
      }
      try {
        await apiRequest(`/api/prescriptions/${pendingPrescriptionScan.prescriptionId}/confirm`, {
          method: 'POST',
          body: { medicines, doctorName: pendingPrescriptionScan.doctorName || null }
        });
        pendingPrescriptionScan = null;
        prescriptionScanError = '';
        activePanel = null;
        showToast('Verified prescription medicines saved directly to schedule.');
        notifyScheduleSync();
        await renderMedicationPage();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Medicine Packaging Scan & Direct Save
    container.querySelector('#medScanCamBtn')?.addEventListener('click', () => openCameraModal(handleMedicineScanUpload));
    container.querySelector('#medScanFileInput')?.addEventListener('change', (e) => {
      if (e.target.files?.[0]) handleMedicineScanUpload(e.target.files[0]);
    });

    const syncPkgEndDate = () => {
      const startISO = ddmmyyyyToISO(document.getElementById('pkgMedStartDate')?.value);
      const dur = Number(document.getElementById('pkgMedDuration')?.value || 0);
      const endEl = document.getElementById('pkgMedEndDate');
      if (endEl && startISO && dur > 0) {
        endEl.value = isoToDDMMYYYY(addDaysISO(startISO, dur));
      }
    };
    container.querySelector('#pkgMedDuration')?.addEventListener('input', syncPkgEndDate);
    container.querySelector('#pkgMedStartDate')?.addEventListener('change', syncPkgEndDate);

    container.querySelector('#pkgMedFrequency')?.addEventListener('change', (e) => {
      const freq = e.target.value;
      const curM = readTime12PickerById('pkgMedMorning');
      const curA = readTime12PickerById('pkgMedAfternoon');
      const curN = readTime12PickerById('pkgMedNight');
      if (freq === 'Once Daily') {
        setTime12PickerById('pkgMedMorning', curM || '09:00', 'AM');
        setTime12PickerById('pkgMedAfternoon', '', 'PM');
        setTime12PickerById('pkgMedNight', '', 'PM');
      } else if (freq === 'Twice Daily') {
        setTime12PickerById('pkgMedMorning', curM || '09:00', 'AM');
        setTime12PickerById('pkgMedAfternoon', '', 'PM');
        setTime12PickerById('pkgMedNight', curN || '21:00', 'PM');
      } else if (freq === 'Thrice Daily') {
        setTime12PickerById('pkgMedMorning', curM || '09:00', 'AM');
        setTime12PickerById('pkgMedAfternoon', curA || '14:00', 'PM');
        setTime12PickerById('pkgMedNight', curN || '21:00', 'PM');
      }
    });

    container.querySelector('#pkgDirectSaveForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const startISO = ddmmyyyyToISO(document.getElementById('pkgMedStartDate')?.value);
      const endISO = ddmmyyyyToISO(document.getElementById('pkgMedEndDate')?.value);
      if (!startISO) {
        showToast('Please enter Start Date in dd-mm-yyyy format.', 'error');
        return;
      }

      const payload = {
        medicineName: document.getElementById('pkgMedName').value.trim(),
        brand: document.getElementById('pkgMedBrand').value.trim(),
        strength: document.getElementById('pkgMedStrength').value.trim(),
        dosage: document.getElementById('pkgMedDosage').value.trim(),
        frequency: document.getElementById('pkgMedFrequency').value,
        foodInstruction: document.getElementById('pkgMedFood').value,
        morningTiming: readTime12PickerById('pkgMedMorning'),
        afternoonTiming: readTime12PickerById('pkgMedAfternoon'),
        nightTiming: readTime12PickerById('pkgMedNight'),
        durationDays: document.getElementById('pkgMedDuration').value ? Number(document.getElementById('pkgMedDuration').value) : null,
        startDate: startISO,
        endDate: endISO || null,
        doctorInstructions: document.getElementById('pkgMedInstructions').value.trim(),
        imageUrl: document.getElementById('pkgImageUrl').value || null,
        uses: document.getElementById('pkgMedUses').value.trim(),
        foodInfo: document.getElementById('pkgMedFoodInfo').value.trim(),
        commonSideEffects: document.getElementById('pkgMedSideEffects').value.trim(),
        importantPrecautions: document.getElementById('pkgMedPrecautions').value.trim()
      };

      if (!payload.morningTiming && !payload.afternoonTiming && !payload.nightTiming) {
        showToast('Please specify at least one timing (Morning, Afternoon, or Night).', 'error');
        return;
      }

      try {
        const res = await apiRequest('/api/medications', { method: 'POST', body: payload });
        pendingMedicineScan = null;
        medicineScanError = '';
        activePanel = null;
        showToast('Medicine verified and saved directly to schedule!');
        notifyScheduleSync(res.medication?.id || null);
        await renderMedicationPage();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#manualMedForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {
        medicineName: document.getElementById('medName').value.trim(),
        brand: document.getElementById('medBrand').value.trim(),
        strength: document.getElementById('medStrength').value.trim(),
        dosage: document.getElementById('medDosage').value.trim(),
        frequency: document.getElementById('medFrequency').value,
        foodInstruction: document.getElementById('medFood').value,
        morningTiming: readTime12PickerById('medMorning'),
        afternoonTiming: readTime12PickerById('medAfternoon'),
        nightTiming: readTime12PickerById('medNight'),
        durationDays: document.getElementById('medDuration').value ? Number(document.getElementById('medDuration').value) : null,
        startDate: document.getElementById('medStartDate').value,
        endDate: document.getElementById('medEndDate').value || null,
        doctorInstructions: document.getElementById('medInstructions').value.trim(),
        imageUrl: document.getElementById('medImageUrl')?.value || null
      };

      try {
        let savedId = editingScheduleId;
        if (editingScheduleId) {
          await apiRequest(`/api/medications/${editingScheduleId}`, { method: 'PUT', body: payload });
          showToast('Medication schedule updated.');
          editingScheduleId = null;
        } else {
          const res = await apiRequest('/api/medications', { method: 'POST', body: payload });
          savedId = res.medication?.id || null;
          showToast('Medication schedule saved.');
        }
        activePanel = null;
        notifyScheduleSync(savedId);
        await renderMedicationPage();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelectorAll('[data-dose-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-dose-id');
        const action = btn.getAttribute('data-dose-action');
        const doseObj = dailyDoses.find((d) => String(d.id) === String(id));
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
            showToast('Dose marked as Taken.');
          } else {
            showToast('Dose status updated.');
          }
          notifyScheduleSync();
          await renderMedicationPage();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-meal-type]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await apiRequest('/api/meals/checkin', {
            method: 'POST',
            body: {
              mealType: btn.getAttribute('data-meal-type'),
              status: btn.getAttribute('data-meal-status'),
              checkinDate: selectedDate
            }
          });
          await renderMedicationPage();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-edit-sched]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editingScheduleId = Number(btn.getAttribute('data-edit-sched'));
        activePanel = 'manual';
        renderMedicationPage();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    container.querySelectorAll('[data-del-sched]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const delId = Number(btn.getAttribute('data-del-sched'));
          await apiRequest(`/api/medications/${delId}`, { method: 'DELETE' });
          showToast('Medication schedule deleted.');
          notifyScheduleSync(delId);
          await renderMedicationPage();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelector('#repFileInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      reportExtracting = true;
      await renderMedicationPage();

      const fd = new FormData();
      fd.append('document', file);
      try {
        const res = await apiRequest('/api/reports/extract', { method: 'POST', body: fd });
        pendingReportDraft = res;
        showToast('Report extracted! Please confirm the details before saving.');
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        reportExtracting = false;
        await renderMedicationPage();
      }
    });

    container.querySelector('#cancelReportExtractBtn')?.addEventListener('click', async () => {
      if (pendingReportDraft?.tempFileName) {
        await apiRequest('/api/reports/discard-temp', {
          method: 'POST',
          body: { tempFileName: pendingReportDraft.tempFileName }
        }).catch(() => {});
      }
      pendingReportDraft = null;
      await renderMedicationPage();
    });

    container.querySelector('#confirmReportForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!pendingReportDraft) return;
      try {
        await apiRequest('/api/reports', {
          method: 'POST',
          body: {
            tempFileName: pendingReportDraft.tempFileName,
            originalName: pendingReportDraft.originalName,
            mimeType: pendingReportDraft.mimeType,
            title: document.getElementById('repTitle').value.trim(),
            reportType: document.getElementById('repType').value,
            reportDate: document.getElementById('repDate').value,
            doctorOrLab: document.getElementById('repDoctorLab').value.trim(),
            notes: document.getElementById('repKeyFindings').value.trim()
          }
        });
        pendingReportDraft = null;
        showToast('Confirmed and saved checkup report to vault.');
        await renderMedicationPage();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelectorAll('[data-view-report]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const repId = btn.getAttribute('data-view-report');
        try {
          const token = getStoredToken();
          const resp = await fetch(`/api/reports/${repId}/file`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            credentials: 'include'
          });
          if (!resp.ok) throw new Error('Unable to load report preview.');
          const blob = await resp.blob();
          const blobUrl = URL.createObjectURL(blob);
          window.open(blobUrl, '_blank', 'noopener');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-del-report]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const repId = btn.getAttribute('data-del-report');
        if (!window.confirm('Delete this saved checkup report?')) return;
        try {
          await apiRequest(`/api/reports/${repId}`, { method: 'DELETE' });
          showToast('Report deleted.');
          await renderMedicationPage();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  } catch (err) {
    container.innerHTML = `<div class="alert-box alert-danger">${escapeHtml(err.message)}</div>`;
  }
}

initAppShell('medication', renderMedicationPage);
