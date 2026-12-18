// MediTrack Care – Singleton High-Precision IST Live Clock Ticker (250ms)

import { getISTNowParts } from './time-utils.js';

let lastTimeStr = '';
let lastDateStr = '';

function updateClockNodes() {
  const ist = getISTNowParts(new Date());
  const nextTimeStr = ist.displayTime12; // e.g., "11:41:05 PM IST"
  const nextDateStr = ist.displayDate;   // e.g., "Monday, 14 December 2026"

  const dateTargets = [
    document.getElementById('ist-clock-date'),
    document.getElementById('liveClockMetaDate'),
    document.getElementById('alarmLiveDate')
  ];
  const timeTargets = [
    document.getElementById('ist-clock-time'),
    document.getElementById('liveClockMetaTime'),
    document.getElementById('alarmLiveClock')
  ];

  // Always check each target individually so newly mounted targets (e.g. alarm overlay or page render) sync immediately
  for (const el of dateTargets) {
    if (!el) continue;
    const targetText = el.id === 'alarmLiveDate' ? `${nextDateStr} (IST)` : nextDateStr;
    if (el.textContent !== targetText) {
      el.textContent = targetText;
    }
  }

  for (const el of timeTargets) {
    if (!el) continue;
    if (el.textContent !== nextTimeStr) {
      el.textContent = nextTimeStr;
    }
  }

  lastTimeStr = nextTimeStr;
  lastDateStr = nextDateStr;
}

export function startISTClockTicker() {
  updateClockNodes();
  if (window.__meditrackClockTimer) {
    return window.__meditrackClockTimer;
  }
  window.__meditrackClockTimer = setInterval(updateClockNodes, 250);
  return window.__meditrackClockTimer;
}

export function syncISTClockNow() {
  updateClockNodes();
}

export function getLastClockSnapshot() {
  return { dateStr: lastDateStr, timeStr: lastTimeStr };
}
