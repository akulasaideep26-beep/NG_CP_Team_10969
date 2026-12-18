// MediTrack Care – Global 12-Hour AM/PM & IST (Asia/Kolkata) Time Utilities

export const IST_TZ = 'Asia/Kolkata';

/**
 * Normalizes "23:28:00", "23:28", "9:05", "11:28 PM", "12:00 AM" -> 24-hour "HH:MM"
 */
export function normalizeToHHMM(timeInput) {
  if (!timeInput) return '';
  if (timeInput instanceof Date && !Number.isNaN(timeInput.getTime())) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: IST_TZ,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(timeInput);
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const hh = map.hour === '24' ? '00' : map.hour;
    return `${hh}:${map.minute}`;
  }
  const trimmed = String(timeInput).trim();
  const ampmMatch = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)$/i);
  if (ampmMatch) {
    let hh = Number(ampmMatch[1]);
    const mm = Number(ampmMatch[2]);
    const mer = ampmMatch[3].toLowerCase();
    if (hh < 1 || hh > 12 || mm < 0 || mm > 59) return '';
    if (mer === 'pm' && hh !== 12) hh += 12;
    if (mer === 'am' && hh === 12) hh = 0;
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
  const match24 = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!match24) return '';
  const hh = Number(match24[1]);
  const mm = Number(match24[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return '';
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Converts 12-hour (hour12: 1..12, minute: 0..59, ampm: 'AM'|'PM') -> 24-hour "HH:MM"
 */
export function to24Hour(hour12, minute, ampm) {
  const h = Number(hour12);
  const m = Number(minute);
  const mer = String(ampm || 'AM').trim().toUpperCase();
  if (!Number.isInteger(h) || h < 1 || h > 12 || !Number.isInteger(m) || m < 0 || m > 59) {
    return '';
  }
  let h24 = h % 12;
  if (mer === 'PM') h24 += 12;
  return `${String(h24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Formats any stored "HH:MM", "HH:MM:SS", or Date object into strict "hh:mm AM/PM"
 */
export function formatTime12(timeInput) {
  const hhmm = normalizeToHHMM(timeInput);
  if (!hhmm) return '';
  const [hStr, mStr] = hhmm.split(':');
  const h24 = Number(hStr);
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${mStr} ${ampm}`;
}

export function parseTo12HourParts(timeInput, defaultAmPm = 'AM') {
  const hhmm = normalizeToHHMM(timeInput);
  if (!hhmm) {
    return { hour12: '', minute: '00', ampm: defaultAmPm };
  }
  const [hStr, mStr] = hhmm.split(':');
  const h24 = Number(hStr);
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return {
    hour12: String(h12).padStart(2, '0'),
    minute: mStr,
    ampm
  };
}

/**
 * Returns IST (Asia/Kolkata) date and strict 12-hour uppercase AM/PM clock parts.
 * displayDate: "Monday, 14 December 2026"
 * displayTime12: "11:41:05 PM IST"
 */
export function getISTNowParts(date = new Date()) {
  const isoParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).formatToParts(date);
  const map = Object.fromEntries(isoParts.map((p) => [p.type, p.value]));
  const hh24Str = map.hour === '24' ? '00' : map.hour;
  const hourNum = Number(hh24Str);
  const isoDate = `${map.year}-${map.month}-${map.day}`;
  const hhmm = `${hh24Str}:${map.minute}`;
  const hhmmss = `${hhmm}:${map.second}`;

  const ampm = hourNum >= 12 ? 'PM' : 'AM';
  const h12 = hourNum % 12 === 0 ? 12 : hourNum % 12;
  const displayTime12 = `${String(h12).padStart(2, '0')}:${map.minute}:${map.second} ${ampm} IST`;
  const displayTime12Short = `${String(h12).padStart(2, '0')}:${map.minute} ${ampm} IST`;

  const labelParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TZ,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).formatToParts(date);
  const lmap = Object.fromEntries(labelParts.map((p) => [p.type, p.value]));
  const displayDate = `${lmap.weekday}, ${lmap.day} ${lmap.month} ${lmap.year}`;

  return {
    isoDate,
    hhmm,
    hhmmss,
    hourNum,
    displayDate,
    displayTime12,
    displayTime12Short
  };
}

/**
 * Renders an accessible 12-hour AM/PM dropdown picker (Hour 01-12, Minute 00-59, AM/PM).
 */
export function renderTime12PickerHtml({
  idPrefix = '',
  namePrefix = '',
  value = '',
  defaultAmPm = 'AM',
  allowEmpty = true,
  disabled = false,
  uncertain = false
} = {}) {
  const parts = parseTo12HourParts(value, defaultAmPm);
  const disAttr = disabled ? 'disabled' : '';
  const uncClass = uncertain ? 'field-uncertain' : '';

  const hourOptions = [
    ...(allowEmpty ? [`<option value="" ${parts.hour12 === '' ? 'selected' : ''}>--</option>`] : []),
    ...Array.from({ length: 12 }, (_, i) => {
      const val = String(i + 1).padStart(2, '0');
      return `<option value="${val}" ${parts.hour12 === val ? 'selected' : ''}>${val}</option>`;
    })
  ].join('');

  const minOptions = Array.from({ length: 60 }, (_, i) => {
    const val = String(i).padStart(2, '0');
    return `<option value="${val}" ${parts.minute === val ? 'selected' : ''}>${val}</option>`;
  }).join('');

  const idH = idPrefix ? `id="${idPrefix}Hour"` : '';
  const idM = idPrefix ? `id="${idPrefix}Min"` : '';
  const idA = idPrefix ? `id="${idPrefix}AmPm"` : '';
  const nameH = namePrefix ? `name="${namePrefix}Hour"` : '';
  const nameM = namePrefix ? `name="${namePrefix}Min"` : '';
  const nameA = namePrefix ? `name="${namePrefix}AmPm"` : '';

  return `
    <div class="time12-picker ${uncClass}">
      <select class="form-control time12-select" ${idH} ${nameH} ${disAttr} aria-label="Hour">
        ${hourOptions}
      </select>
      <span class="time12-sep">:</span>
      <select class="form-control time12-select" ${idM} ${nameM} ${disAttr} aria-label="Minute">
        ${minOptions}
      </select>
      <select class="form-control time12-ampm" ${idA} ${nameA} ${disAttr} aria-label="AM or PM">
        <option value="AM" ${parts.ampm === 'AM' ? 'selected' : ''}>AM</option>
        <option value="PM" ${parts.ampm === 'PM' ? 'selected' : ''}>PM</option>
      </select>
    </div>
  `;
}

export function readTime12PickerById(idPrefix) {
  const h = document.getElementById(`${idPrefix}Hour`)?.value || '';
  const m = document.getElementById(`${idPrefix}Min`)?.value || '00';
  const a = document.getElementById(`${idPrefix}AmPm`)?.value || 'AM';
  if (!h) return null;
  return to24Hour(h, m, a);
}

export function readTime12PickerByForm(form, namePrefix) {
  const h = form[`${namePrefix}Hour`]?.value || '';
  const m = form[`${namePrefix}Min`]?.value || '00';
  const a = form[`${namePrefix}AmPm`]?.value || 'AM';
  if (!h) return null;
  return to24Hour(h, m, a);
}

export function setTime12PickerById(idPrefix, time24Or12, defaultAmPm = 'AM') {
  const parts = parseTo12HourParts(time24Or12, defaultAmPm);
  const hEl = document.getElementById(`${idPrefix}Hour`);
  const mEl = document.getElementById(`${idPrefix}Min`);
  const aEl = document.getElementById(`${idPrefix}AmPm`);
  if (hEl) hEl.value = parts.hour12;
  if (mEl) mEl.value = parts.minute;
  if (aEl) aEl.value = parts.ampm;
}
