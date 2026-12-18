// MediTrack Care – Shared Application Shell (Soft Lavender Care, Protected 250ms IST Clock, Live Search & Global Alarm)

import { apiRequest, getActivePatientId, setActivePatientId, setStoredToken } from './api.js';
import { LANGUAGES, t } from './translations.js';
import { registerServiceWorker } from './notifications.js';
import { initGlobalAlarmEngine } from './alarm-engine.js';
import { initChatbotWidget } from './chatbot.js';
import { startISTClockTicker, syncISTClockNow } from './clock.js';
import { formatTime12, getISTNowParts } from './time-utils.js';

export const NAV_ITEMS = [
  { key: 'dashboard', href: '/dashboard.html', icon: 'layout-dashboard', labelKey: 'navDashboard' },
  { key: 'medication', href: '/medication.html', icon: 'pill', labelKey: 'navMedication' },
  { key: 'medicine-info', href: '/medicine-information.html', icon: 'book-open-check', labelKey: 'navMedicineInfo' },
  { key: 'reminders', href: '/reminders.html', icon: 'bell-ring', labelKey: 'navReminders' },
  { key: 'nutrition', href: '/nutrition.html', icon: 'utensils', labelKey: 'navNutrition' },
  { key: 'family-chat', href: '/family-chat.html', icon: 'messages-square', labelKey: 'navFamilyChat' },
  { key: 'caregivers', href: '/caregivers.html', icon: 'users', labelKey: 'navCaregivers' },
  { key: 'profile', href: '/profile.html', icon: 'user-round', labelKey: 'navProfile' },
  { key: 'settings', href: '/settings.html', icon: 'settings', labelKey: 'navSettings' }
];

const THEME_OPTIONS = [
  { id: 'soft-lavender', label: 'Soft Lavender Care' },
  { id: 'modern-clinical', label: 'Modern Clinical Blue' },
  { id: 'mint-healthcare', label: 'Mint Healthcare' },
  { id: 'dark-premium', label: 'Dark Premium Medical' }
];

let currentUser = null;
let currentPreferences = {
  theme: localStorage.getItem('meditrack_theme') || 'soft-lavender',
  language: localStorage.getItem('meditrack_lang') || 'en',
  viewMode: localStorage.getItem('meditrack_view_mode') || 'desktop',
  soundAlertsEnabled: true,
  soundTone: 'gentle_chime',
  alarmVolume: 80,
  mealTimes: { breakfast: '08:00', lunch: '13:00', snacks: '17:00', dinner: '20:00' },
  voiceOverEnabled: true,
  pushNotificationsEnabled: true
};

let pendingNotifCount = 0;
let cachedNotifications = [];
let cachedUpcomingReminders = [];
let cachedCatalogItems = [];
let pageRenderCallback = null;
let alarmEngineStarted = false;

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function showToast(message, type = 'info') {
  let region = document.getElementById('toastRegion');
  if (!region) {
    region = document.createElement('div');
    region.id = 'toastRegion';
    region.className = 'toast-region';
    document.body.appendChild(region);
  }
  const el = document.createElement('div');
  el.className = 'toast';
  if (type === 'error') {
    el.style.background = 'var(--danger)';
    el.style.color = '#fff';
  }
  el.textContent = message;
  region.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

export function renderIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

export function applyTheme(theme) {
  const valid = ['soft-lavender', 'modern-clinical', 'mint-healthcare', 'dark-premium'].includes(theme)
    ? theme
    : 'soft-lavender';
  currentPreferences.theme = valid;
  document.documentElement.setAttribute('data-theme', valid);
  localStorage.setItem('meditrack_theme', valid);
}

export function applyLanguage(lang) {
  const valid = LANGUAGES.some((l) => l.code === lang) ? lang : 'en';
  currentPreferences.language = valid;
  document.documentElement.setAttribute('lang', valid);
  localStorage.setItem('meditrack_lang', valid);
}

export function applyViewMode(viewMode) {
  const valid = viewMode === 'phone' ? 'phone' : 'desktop';
  currentPreferences.viewMode = valid;
  localStorage.setItem('meditrack_view_mode', valid);
  if (valid === 'phone') {
    document.documentElement.setAttribute('data-view', 'phone');
  } else {
    document.documentElement.removeAttribute('data-view');
  }
}

export function getState() {
  return {
    user: currentUser,
    preferences: currentPreferences,
    lang: currentPreferences.language
  };
}

export function setNotificationBadgeCount(count) {
  pendingNotifCount = Number(count) || 0;
  const topBadge = document.getElementById('topbarNotifBadge');
  if (topBadge) {
    topBadge.textContent = String(pendingNotifCount);
    topBadge.classList.toggle('hidden', pendingNotifCount <= 0);
  }
  const sideBadge = document.getElementById('sidebarNotifBadge');
  if (sideBadge) {
    sideBadge.textContent = String(pendingNotifCount);
    sideBadge.classList.toggle('hidden', pendingNotifCount <= 0);
  }
}

function buildNotificationPopoverItemsHtml() {
  return (
    cachedUpcomingReminders
      .slice(0, 3)
      .map(
        (r) => `
      <a href="/reminders.html" class="popover-item">
        <div style="min-width:0;">
          <div style="font-weight:700;font-size:0.82rem;">${escapeHtml(r.medicine_name || r.title)}</div>
          <div class="muted-text" style="font-size:0.73rem;">${escapeHtml(formatTime12(r.reminder_time))} IST • ${escapeHtml(r.status)}</div>
        </div>
        <span class="badge badge-pending">Due</span>
      </a>`
      )
      .join('') ||
    cachedNotifications
      .slice(0, 3)
      .map(
        (n) => `
      <a href="/reminders.html" class="popover-item">
        <div style="min-width:0;">
          <div style="font-weight:700;font-size:0.82rem;">${escapeHtml(n.title)}</div>
          <div class="muted-text" style="font-size:0.73rem;">${escapeHtml(n.action_taken || n.delivery_status)}</div>
        </div>
      </a>`
      )
      .join('') ||
    `<div class="muted-text" style="padding:10px 12px;">No pending alerts.</div>`
  );
}

function updateNotificationPopoverInPlace() {
  const listEl = document.getElementById('notifPopoverItems');
  if (listEl) {
    listEl.innerHTML = buildNotificationPopoverItemsHtml();
  }
}

async function persistPreferences(patch) {
  currentPreferences = { ...currentPreferences, ...patch };
  try {
    await apiRequest('/api/settings', {
      method: 'PUT',
      body: currentPreferences,
      includePatientQuery: false
    });
  } catch {
    // Non-blocking fallback
  }
}

function getInitials(name = 'User') {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((n) => n[0].toUpperCase())
      .join('') || 'MC'
  );
}

function getFirstName(name = 'User') {
  return String(name).trim().split(/\s+/)[0] || 'User';
}

function renderAvatarInner(user) {
  if (user?.avatarUrl) {
    return `<img src="${escapeHtml(user.avatarUrl)}" alt="${escapeHtml(user.fullName || 'Profile')}" class="avatar-photo-img" />`;
  }
  return escapeHtml(getInitials(user?.fullName || 'User'));
}

function isSidebarCollapsed() {
  return localStorage.getItem('meditrack_sidebar_collapsed') === '1';
}

function renderShellChroming(activeKey) {
  const lang = currentPreferences.language;
  const user = currentUser || { fullName: 'Patient', role: 'patient', age: null, assignedPatients: [] };

  const sidebarEl = document.getElementById('appSidebar');
  const topbarEl = document.getElementById('appTopbar');
  const bottomNavEl = document.getElementById('appBottomNav');

  if (sidebarEl) {
    sidebarEl.classList.toggle('collapsed', isSidebarCollapsed());

    const activeAssigned =
      user.role === 'caregiver' && Array.isArray(user.assignedPatients)
        ? user.assignedPatients.find((p) => p.patient_id === Number(getActivePatientId() || user.assignedPatients[0]?.patient_id))
        : null;

    const roleSub =
      user.role === 'patient' && user.age
        ? `Patient • ${user.age} yrs`
        : user.role === 'caregiver'
        ? activeAssigned
          ? `Caregiver → ${activeAssigned.full_name}`
          : 'Caregiver Account'
        : 'Patient';

    const navLinks = NAV_ITEMS.map(
      (item) => `
      <a href="${item.href}" class="nav-item ${item.key === activeKey ? 'active' : ''}" title="${escapeHtml(t(item.labelKey, lang))}">
        <span class="nav-item-main">
          <i data-lucide="${item.icon}"></i>
          <span class="nav-label">${t(item.labelKey, lang)}</span>
        </span>
        ${
          item.key === 'reminders'
            ? `<span id="sidebarNotifBadge" class="nav-pill-count ${pendingNotifCount > 0 ? '' : 'hidden'}">${pendingNotifCount}</span>`
            : ''
        }
      </a>`
    ).join('');

    sidebarEl.innerHTML = `
      <div class="brand-header">
        <div class="brand-logo">
          <img src="/assets/meditrack-icon.png" alt="MediTrack" />
        </div>
        <div class="brand-text">
          <div class="brand-title">${t('appName', lang)}</div>
          <div class="brand-subtitle">CARE SUITE</div>
        </div>
      </div>

      <div class="profile-mini-card" title="${escapeHtml(user.fullName)}">
        <div class="avatar-circle">${renderAvatarInner(user)}</div>
        <div class="profile-mini-text" style="min-width:0;">
          <div class="profile-mini-name">${escapeHtml(user.fullName)}</div>
          <div class="muted-text" style="font-size:0.74rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(roleSub)}</div>
        </div>
      </div>

      <nav class="sidebar-nav" aria-label="Primary Navigation">
        ${navLinks}
      </nav>

      <div class="sidebar-footer">
        <div class="sidebar-tagline">${t('everyReminderTagline', lang)}</div>
      </div>
    `;
  }

  if (topbarEl) {
    const dt = getISTNowParts();
    const caregiverPatientSelector =
      user.role === 'caregiver' && Array.isArray(user.assignedPatients) && user.assignedPatients.length
        ? `<select id="topbarPatientSelect" class="select-pill" aria-label="Select Assigned Patient">
            ${user.assignedPatients
              .map(
                (p) =>
                  `<option value="${p.patient_id}" ${
                    Number(getActivePatientId() || user.assignedPatients[0].patient_id) === p.patient_id ? 'selected' : ''
                  }>${escapeHtml(p.full_name)}</option>`
              )
              .join('')}
          </select>`
        : '';

    topbarEl.innerHTML = `
      <div class="topbar-left">
        <button type="button" id="sidebarToggleBtn" class="sidebar-toggle-btn" aria-label="Toggle Navigation Drawer" title="Toggle Sidebar">
          ≡
        </button>
        <a href="/dashboard.html" class="mobile-appbar-brand">
          <span class="mobile-brand-badge"><img src="/assets/meditrack-icon.png" alt="MediTrack" /></span>
          <span>MediTrack</span>
        </a>
        <form id="topbarSearchForm" class="topbar-search-form" autocomplete="off">
          <i data-lucide="search" class="topbar-search-icon"></i>
          <input type="search" id="topbarSearchInput" class="topbar-search-input" placeholder="${escapeHtml(t('searchPlaceholder', lang))}" />
          <div id="topbarSearchResults" class="search-results-popover hidden"></div>
        </form>
      </div>
      <div class="topbar-controls">
        ${caregiverPatientSelector}
        <div class="topbar-clock" id="topbarClock">
          <div class="topbar-clock-date" id="ist-clock-date">${escapeHtml(dt.displayDate)}</div>
          <div class="topbar-clock-time" id="ist-clock-time">${escapeHtml(dt.displayTime12)}</div>
        </div>

        <select id="topbarLangSelect" class="select-pill" aria-label="Language">
          ${LANGUAGES.map(
            (l) => `<option value="${l.code}" ${l.code === lang ? 'selected' : ''}>${l.label}</option>`
          ).join('')}
        </select>

        <div class="dropdown-anchor">
          <button type="button" id="themePaletteBtn" class="icon-circle-btn" aria-label="Switch Theme" title="Switch Theme">
            <i data-lucide="palette" style="width:17px;height:17px;"></i>
          </button>
          <div id="themePopover" class="popover-menu hidden">
            ${THEME_OPTIONS.map(
              (th) => `
              <button type="button" class="popover-item ${currentPreferences.theme === th.id ? 'active' : ''}" data-quick-theme="${th.id}">
                <span>${escapeHtml(th.label)}</span>
                ${currentPreferences.theme === th.id ? '<span>✓</span>' : ''}
              </button>`
            ).join('')}
          </div>
        </div>

        <div class="dropdown-anchor">
          <button type="button" id="notifBellBtn" class="icon-circle-btn" aria-label="Notifications" title="Reminders & Notifications">
            <i data-lucide="bell" style="width:17px;height:17px;"></i>
            <span id="topbarNotifBadge" class="notif-count-badge ${pendingNotifCount > 0 ? '' : 'hidden'}">${pendingNotifCount}</span>
          </button>
          <div id="notifPopover" class="popover-menu hidden" style="min-width:290px;">
            <div style="padding:6px 10px;font-weight:700;font-size:0.82rem;border-bottom:1px solid var(--border-color);">
              Pending &amp; Recent Alerts
            </div>
            <div id="notifPopoverItems">${buildNotificationPopoverItemsHtml()}</div>
            <a href="/reminders.html" class="popover-item" style="justify-content:center;color:var(--primary);border-top:1px solid var(--border-color);margin-top:4px;">
              Open Reminders &amp; Alarms →
            </a>
          </div>
        </div>

        <div class="dropdown-anchor">
          <button type="button" id="userMenuBtn" class="user-pill-btn">
            <span class="avatar-circle-sm">${renderAvatarInner(user)}</span>
            <span class="user-pill-name">${escapeHtml(getFirstName(user.fullName))}</span>
            <i data-lucide="chevron-down" style="width:14px;height:14px;"></i>
          </button>
          <div id="userPopover" class="popover-menu hidden">
            <div style="padding:8px 12px;border-bottom:1px solid var(--border-color);">
              <div style="font-weight:700;font-size:0.84rem;">${escapeHtml(user.fullName)}</div>
              <div class="muted-text" style="font-size:0.74rem;text-transform:capitalize;">${escapeHtml(user.role)}</div>
            </div>
            <a href="/profile.html" class="popover-item">${t('navProfile', lang)}</a>
            <a href="/settings.html" class="popover-item">${t('navSettings', lang)}</a>
            <button type="button" id="topbarSwitchRoleBtn" class="popover-item">Switch Role / Account</button>
            <button type="button" id="topbarLogoutBtn" class="popover-item" style="color:var(--danger);">${t('logout', lang)}</button>
          </div>
        </div>
      </div>
    `;

    topbarEl.querySelector('#sidebarToggleBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const isCompactViewport = window.innerWidth <= 860 || document.documentElement.getAttribute('data-view') === 'phone';
      if (isCompactViewport) {
        sidebarEl?.classList.toggle('mobile-open');
      } else if (sidebarEl) {
        const nextCollapsed = !sidebarEl.classList.contains('collapsed');
        sidebarEl.classList.toggle('collapsed', nextCollapsed);
        localStorage.setItem('meditrack_sidebar_collapsed', nextCollapsed ? '1' : '0');
      }
    });

    const searchInput = topbarEl.querySelector('#topbarSearchInput');
    const searchResultsEl = topbarEl.querySelector('#topbarSearchResults');

    const renderLiveSearch = (q) => {
      if (!searchResultsEl) return;
      const trimmed = q.trim().toLowerCase();
      if (!trimmed) {
        searchResultsEl.classList.add('hidden');
        return;
      }

      const modMatches = NAV_ITEMS.filter((n) => t(n.labelKey, lang).toLowerCase().includes(trimmed)).map((n) => ({
        href: n.href,
        title: t(n.labelKey, lang),
        badge: 'Module'
      }));

      const medMatches = cachedCatalogItems
        .filter(
          (m) =>
            String(m.medicine_name || '').toLowerCase().includes(trimmed) ||
            String(m.generic_name || '').toLowerCase().includes(trimmed) ||
            String(m.brand_examples || '').toLowerCase().includes(trimmed)
        )
        .slice(0, 5)
        .map((m) => ({
          href: `/medicine-information.html?med=${encodeURIComponent(m.medicine_info_id || m.medicine_name)}`,
          title: m.medicine_name,
          badge: m.brand_examples ? m.brand_examples.split(',')[0].trim() : 'Medicine'
        }));

      const combined = [...modMatches, ...medMatches].slice(0, 7);
      if (!combined.length) {
        searchResultsEl.innerHTML = `<div class="muted-text" style="padding:8px 12px;">No matches found. Press Enter to search Medicine Info.</div>`;
      } else {
        searchResultsEl.innerHTML = combined
          .map(
            (item) => `
          <a href="${item.href}" class="search-result-item">
            <span>${escapeHtml(item.title)}</span>
            <span class="badge badge-neutral">${escapeHtml(item.badge)}</span>
          </a>`
          )
          .join('');
      }
      searchResultsEl.classList.remove('hidden');
    };

    searchInput?.addEventListener('input', (e) => renderLiveSearch(e.target.value));
    searchInput?.addEventListener('focus', (e) => {
      if (e.target.value.trim()) renderLiveSearch(e.target.value);
    });

    topbarEl.querySelector('#topbarSearchForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = searchInput.value.trim();
      if (!q) return;
      const lower = q.toLowerCase();
      const matchedModule = NAV_ITEMS.find((n) => t(n.labelKey, lang).toLowerCase().includes(lower));
      if (matchedModule) {
        window.location.href = matchedModule.href;
      } else {
        window.location.href = `/medicine-information.html?q=${encodeURIComponent(q)}`;
      }
    });

    topbarEl.querySelector('#topbarLangSelect')?.addEventListener('change', async (e) => {
      const nextLang = e.target.value;
      applyLanguage(nextLang);
      renderShellChroming(activeKey);
      if (typeof pageRenderCallback === 'function') {
        await pageRenderCallback();
      }
      await persistPreferences({ language: nextLang });
    });

    topbarEl.querySelector('#topbarPatientSelect')?.addEventListener('change', async (e) => {
      setActivePatientId(Number(e.target.value));
      renderShellChroming(activeKey);
      if (typeof pageRenderCallback === 'function') {
        await pageRenderCallback();
      }
    });

    const themePop = topbarEl.querySelector('#themePopover');
    const notifPop = topbarEl.querySelector('#notifPopover');
    const userPop = topbarEl.querySelector('#userPopover');

    topbarEl.querySelector('#themePaletteBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      userPop?.classList.add('hidden');
      notifPop?.classList.add('hidden');
      themePop?.classList.toggle('hidden');
    });

    topbarEl.querySelector('#notifBellBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      themePop?.classList.add('hidden');
      userPop?.classList.add('hidden');
      notifPop?.classList.toggle('hidden');
    });

    topbarEl.querySelector('#userMenuBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      themePop?.classList.add('hidden');
      notifPop?.classList.add('hidden');
      userPop?.classList.toggle('hidden');
    });

    topbarEl.querySelectorAll('[data-quick-theme]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const theme = btn.getAttribute('data-quick-theme');
        applyTheme(theme);
        renderShellChroming(activeKey);
        if (typeof pageRenderCallback === 'function') {
          await pageRenderCallback();
        }
        await persistPreferences({ theme });
      });
    });

    topbarEl.querySelector('#topbarLogoutBtn')?.addEventListener('click', handleLogout);
    topbarEl.querySelector('#topbarSwitchRoleBtn')?.addEventListener('click', handleLogout);
  }

  if (bottomNavEl) {
    const mobileTabs = [
      { key: 'dashboard', href: '/dashboard.html', icon: 'home', label: 'Home' },
      { key: 'medication', href: '/medication.html', icon: 'pill', label: 'Schedule' },
      { key: 'reminders', href: '/reminders.html', icon: 'bell-ring', label: 'Reminders' },
      { key: 'nutrition', href: '/nutrition.html', icon: 'utensils', label: 'Nutrition' }
    ];
    bottomNavEl.innerHTML = `
      ${mobileTabs
        .map(
          (item) => `
        <a href="${item.href}" class="${item.key === activeKey ? 'active' : ''}">
          <i data-lucide="${item.icon}" style="width:18px;height:18px;"></i>
          <span>${item.label}</span>
        </a>`
        )
        .join('')}
      <button type="button" id="bottomMoreBtn">
        <i data-lucide="messages-square" style="width:18px;height:18px;"></i>
        <span>More/Chat</span>
      </button>
    `;
    bottomNavEl.querySelector('#bottomMoreBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      sidebarEl?.classList.toggle('mobile-open');
    });
  }

  renderIcons();
  syncISTClockNow();
}

export async function handleLogout() {
  try {
    await apiRequest('/api/auth/logout', { method: 'POST', skipAuthRedirect: true, includePatientQuery: false });
  } catch {
    // Clear local state regardless
  }
  setStoredToken('');
  setActivePatientId(null);
  localStorage.removeItem('meditrack_user');
  window.location.href = '/index.html';
}

export async function initAppShell(activeKey, onRender) {
  pageRenderCallback = onRender;

  applyTheme(currentPreferences.theme);
  applyLanguage(currentPreferences.language);
  applyViewMode(currentPreferences.viewMode);
  registerServiceWorker();

  try {
    const data = await apiRequest('/api/auth/me', { includePatientQuery: false });
    currentUser = data.user;
    localStorage.setItem('meditrack_user', JSON.stringify(currentUser));

    if (currentUser.preferences) {
      currentPreferences = { ...currentPreferences, ...currentUser.preferences };
      applyTheme(currentPreferences.theme);
      applyLanguage(currentPreferences.language);
      applyViewMode(currentPreferences.viewMode);
    }

    if (currentUser.role === 'caregiver') {
      const assigned = currentUser.assignedPatients || [];
      const storedPid = getActivePatientId();
      if (assigned.length && (!storedPid || !assigned.some((p) => p.patient_id === storedPid))) {
        setActivePatientId(assigned[0].patient_id);
      }
    } else {
      setActivePatientId(null);
    }
  } catch {
    return null;
  }

  renderShellChroming(activeKey);
  startISTClockTicker();
  initChatbotWidget();

  // Load pending reminders & medicine catalog in background without touching the clock DOM
  Promise.all([
    apiRequest('/api/reminders').catch(() => null),
    apiRequest('/api/medicine-information').catch(() => null)
  ]).then(([rem, medInfo]) => {
    if (rem) {
      const pending = (rem.reminders || []).filter((r) => r.status === 'Scheduled' || r.status === 'Snoozed');
      cachedUpcomingReminders = pending;
      cachedNotifications = rem.notificationHistory || [];
      setNotificationBadgeCount(pending.length);
      updateNotificationPopoverInPlace();
    }
    if (medInfo) {
      cachedCatalogItems = medInfo.verifiedCatalog || [];
    }
  });

  if (typeof onRender === 'function') {
    await onRender();
    syncISTClockNow();
  }

  if (!alarmEngineStarted) {
    alarmEngineStarted = true;
    initGlobalAlarmEngine({
      getState,
      showToast,
      onActionCompleted: async () => {
        if (typeof pageRenderCallback === 'function') {
          await pageRenderCallback();
        }
        try {
          const rem = await apiRequest('/api/reminders');
          const pending = (rem.reminders || []).filter((r) => r.status === 'Scheduled' || r.status === 'Snoozed');
          cachedUpcomingReminders = pending;
          cachedNotifications = rem.notificationHistory || [];
          setNotificationBadgeCount(pending.length);
          updateNotificationPopoverInPlace();
        } catch {
          // ignore
        }
      }
    });
  }

  document.addEventListener('click', (e) => {
    const sidebar = document.getElementById('appSidebar');
    const toggleBtn = document.getElementById('sidebarToggleBtn');
    const moreBtn = document.getElementById('bottomMoreBtn');
    if (
      sidebar &&
      sidebar.classList.contains('mobile-open') &&
      !sidebar.contains(e.target) &&
      !toggleBtn?.contains(e.target) &&
      !moreBtn?.contains(e.target)
    ) {
      sidebar.classList.remove('mobile-open');
    }

    const searchForm = document.getElementById('topbarSearchForm');
    if (searchForm && !searchForm.contains(e.target)) {
      document.getElementById('topbarSearchResults')?.classList.add('hidden');
    }

    document.getElementById('themePopover')?.classList.add('hidden');
    document.getElementById('notifPopover')?.classList.add('hidden');
    document.getElementById('userPopover')?.classList.add('hidden');
  });

  return { user: currentUser, preferences: currentPreferences };
}

export function refreshShell(activeKey) {
  renderShellChroming(activeKey);
  startISTClockTicker();
  initChatbotWidget();
}
