// MediTrack Care – Private Family & Doctor Chat (Text, Voice Notes, Quick Stickers & Checkup Report Sharing)

import { apiRequest, getStoredToken } from './api.js';
import { escapeHtml, getState, initAppShell, renderIcons, showToast } from './app.js';

let activeScope = 'family_group';
let activeCaregiverId = null;
let contactsData = null;
let messagesCache = [];
let pollIntervalId = null;
let mediaRecorder = null;
let recordingChunks = [];
let recordingStartedAt = 0;

const QUICK_STICKERS = [
  '💊 Took my medicines',
  '🍽️ Had my meal',
  '😊 Feeling good today',
  '💧 Drank water',
  '🩺 Requesting doctor review'
];

function getInitials(name = 'U') {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((n) => n[0].toUpperCase())
      .join('') || 'U'
  );
}

function renderAvatar(url, name, size = '38px') {
  if (url) {
    return `<div class="avatar-circle" style="width:${size};height:${size};border-radius:12px;"><img src="${escapeHtml(url)}" alt="${escapeHtml(name)}" class="avatar-photo-img" /></div>`;
  }
  return `<div class="avatar-circle" style="width:${size};height:${size};border-radius:12px;font-size:0.82rem;">${escapeHtml(getInitials(name))}</div>`;
}

function formatMsgTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d
    .toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    })
    .replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase());
}

function buildMessagesHtml(user) {
  if (!messagesCache.length) {
    return `<div class="alert-box alert-info">No messages in this private channel yet. Say hello, send a voice note, or share a checkup report!</div>`;
  }
  return messagesCache
    .map((m) => {
      const mine = m.sender_user_id === user?.id;
      const roleLabel =
        m.sender_role === 'doctor' ? 'Doctor' : m.sender_role === 'patient' ? 'Patient' : 'Family';

      let bodyHtml = `<div>${escapeHtml(m.content || '')}</div>`;
      if (m.message_type === 'sticker') {
        bodyHtml = `<div style="font-size:1.05rem;font-weight:700;">${escapeHtml(m.content)}</div>`;
      } else if (m.message_type === 'voice' && m.voice_audio_url) {
        bodyHtml = `
          <div style="display:flex;flex-direction:column;gap:6px;">
            <div style="font-size:0.8rem;font-weight:600;">🎙️ Voice Message (${escapeHtml(m.duration_sec || 0)}s)</div>
            <audio controls src="${escapeHtml(m.voice_audio_url)}" style="max-width:240px;height:36px;"></audio>
          </div>`;
      } else if (m.message_type === 'report_share' && m.shared_report_id) {
        bodyHtml = `
          <div style="padding:10px 12px;border-radius:12px;background:var(--bg-surface);border:1px solid var(--border-color);display:flex;flex-direction:column;gap:6px;">
            <div style="font-weight:700;font-size:0.86rem;">📄 Shared Checkup Report: ${escapeHtml(m.report_title || 'Report')}</div>
            <div class="muted-text" style="font-size:0.75rem;">${escapeHtml(m.report_type || 'Lab Report')} ${m.report_date ? `• ${escapeHtml(m.report_date)}` : ''}</div>
            <button type="button" class="btn btn-sm btn-soft" data-chat-open-report="${m.shared_report_id}">Open Report</button>
          </div>`;
      }

      return `
        <div class="chat-bubble ${mine ? 'mine' : ''}">
          <div class="chat-bubble-meta">
            ${renderAvatar(m.sender_avatar_url, m.sender_name, '22px')}
            <strong>${escapeHtml(m.sender_name)}</strong>
            <span class="badge badge-neutral" style="padding:1px 6px;font-size:0.68rem;">${escapeHtml(roleLabel)}</span>
            <span>• ${escapeHtml(formatMsgTime(m.created_at))} IST</span>
          </div>
          ${bodyHtml}
        </div>`;
    })
    .join('');
}

async function fetchMessages(user, scrollBottom = true) {
  const params = new URLSearchParams();
  params.set('scope', activeScope);
  if (activeCaregiverId) params.set('caregiverId', String(activeCaregiverId));
  const res = await apiRequest(`/api/chat/messages?${params.toString()}`);
  messagesCache = res.messages || [];

  const scrollEl = document.getElementById('chatMessagesScroll');
  if (scrollEl) {
    scrollEl.innerHTML = buildMessagesHtml(user);
    if (scrollBottom) scrollEl.scrollTop = scrollEl.scrollHeight;
    bindReportPreviewButtons(scrollEl);
  }
}

function bindReportPreviewButtons(rootEl) {
  rootEl.querySelectorAll('[data-chat-open-report]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-chat-open-report');
      try {
        const token = getStoredToken();
        const resp = await fetch(`/api/reports/${id}/file`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          credentials: 'include'
        });
        if (!resp.ok) throw new Error('Unable to open shared report.');
        const blob = await resp.blob();
        window.open(URL.createObjectURL(blob), '_blank', 'noopener');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

async function renderFamilyChatPage() {
  const container = document.getElementById('pageContent');
  const { user } = getState();
  if (pollIntervalId) {
    clearInterval(pollIntervalId);
    pollIntervalId = null;
  }

  try {
    contactsData = await apiRequest('/api/chat/contacts');
    const family = contactsData.familyMembers || [];
    const doctors = contactsData.doctors || [];
    const reports = contactsData.shareableReports || [];

    const activeTitle =
      activeScope === 'family_group'
        ? 'Verified Family Circle'
        : activeScope === 'doctor'
        ? doctors[0]?.caregiver_name || 'Assigned Family Doctor'
        : contactsData.contacts?.find((c) => c.id === activeCaregiverId)?.caregiver_name || 'Caregiver Chat';

    container.innerHTML = `
      <section class="welcome-banner">
        <div style="display:flex;align-items:center;gap:14px;">
          ${renderAvatar(contactsData.patient?.avatarUrl, contactsData.patient?.fullName || 'Patient', '54px')}
          <div>
            <h1>Private Family &amp; Doctor Chat</h1>
            <p class="welcome-subtitle">End-to-end verified circle for ${escapeHtml(contactsData.patient?.fullName || 'Patient')} — strictly restricted to authorized family &amp; doctors.</p>
          </div>
        </div>
        <span class="badge badge-taken">🔒 Verified Circle Only</span>
      </section>

      <section class="chat-shell">
        <!-- Left Contacts & Channels -->
        <div class="card chat-contacts-pane">
          <div style="font-weight:700;font-size:0.86rem;color:var(--text-secondary);">Channels &amp; Verified Contacts</div>

          <button type="button" class="chat-contact-item ${activeScope === 'family_group' ? 'active' : ''}" data-pick-scope="family_group">
            ${renderAvatar(null, 'FC', '40px')}
            <div style="min-width:0;flex:1;">
              <div style="font-weight:700;font-size:0.9rem;">Family Circle Group</div>
              <div class="muted-text" style="font-size:0.75rem;">Spouse, Children &amp; Patient (${family.length})</div>
            </div>
          </button>

          ${doctors
            .map(
              (doc) => `
            <button type="button" class="chat-contact-item ${activeScope === 'doctor' && activeCaregiverId === doc.id ? 'active' : ''}"
              data-pick-scope="doctor" data-pick-cg="${doc.id}">
              ${renderAvatar(doc.avatar_url, doc.caregiver_name, '40px')}
              <div style="min-width:0;flex:1;">
                <div style="font-weight:700;font-size:0.9rem;">${escapeHtml(doc.caregiver_name)}</div>
                <div class="muted-text" style="font-size:0.75rem;">Assigned Doctor • ${escapeHtml(doc.relationship)}</div>
              </div>
            </button>`
            )
            .join('')}

          ${family
            .map(
              (fam) => `
            <button type="button" class="chat-contact-item ${activeScope === 'caregiver' && activeCaregiverId === fam.id ? 'active' : ''}"
              data-pick-scope="caregiver" data-pick-cg="${fam.id}">
              ${renderAvatar(fam.avatar_url, fam.caregiver_name, '40px')}
              <div style="min-width:0;flex:1;">
                <div style="font-weight:700;font-size:0.9rem;">${escapeHtml(fam.caregiver_name)}</div>
                <div class="muted-text" style="font-size:0.75rem;">${escapeHtml(fam.relationship)}</div>
              </div>
            </button>`
            )
            .join('')}

          ${
            !doctors.length && !family.length
              ? `<div class="muted-text" style="font-size:0.8rem;">Add family members or your Family Doctor in Caregivers to unlock direct chats.</div>`
              : ''
          }
        </div>

        <!-- Right WhatsApp-Style Chat Thread -->
        <div class="card chat-main-pane">
          <div class="chat-thread-header">
            <div style="display:flex;align-items:center;gap:10px;">
              <span class="section-icon-badge" style="background:var(--bg-badge);color:var(--primary);"><i data-lucide="messages-square"></i></span>
              <div>
                <div style="font-weight:700;font-size:0.96rem;">${escapeHtml(activeTitle)}</div>
                <div class="muted-text" style="font-size:0.75rem;">Text, voice recordings, health stickers &amp; medical checkup reports</div>
              </div>
            </div>
            ${
              reports.length
                ? `<div style="display:flex;gap:6px;align-items:center;">
                    <select id="chatShareReportSelect" class="select-pill" style="max-width:190px;">
                      <option value="">Share Report...</option>
                      ${reports.map((r) => `<option value="${r.id}">${escapeHtml(r.title)}</option>`).join('')}
                    </select>
                    <button type="button" id="chatShareReportBtn" class="btn btn-sm btn-soft">Share</button>
                  </div>`
                : ''
            }
          </div>

          <div class="chat-messages-scroll" id="chatMessagesScroll"></div>

          <div class="chat-stickers-bar">
            ${QUICK_STICKERS.map(
              (st) =>
                `<button type="button" class="chatbot-chip" data-chat-sticker="${escapeHtml(st)}">${escapeHtml(st)}</button>`
            ).join('')}
          </div>

          <form id="chatComposerForm" class="chat-composer-bar">
            <button type="button" id="voiceRecBtn" class="btn btn-secondary" title="Record Voice Note">
              <i data-lucide="mic" style="width:16px;height:16px;"></i>
              <span id="voiceRecLabel">Voice Note</span>
            </button>
            <input type="text" id="chatTextInput" class="form-control" style="flex:1;min-width:160px;" placeholder="Type a message to your verified circle..." autocomplete="off" />
            <button type="submit" class="btn btn-primary">
              <i data-lucide="send" style="width:15px;height:15px;"></i> Send
            </button>
          </form>
        </div>
      </section>
    `;

    renderIcons();
    await fetchMessages(user, true);

    pollIntervalId = setInterval(() => {
      if (document.getElementById('chatMessagesScroll')) {
        fetchMessages(user, false).catch(() => {});
      }
    }, 4000);

    container.querySelectorAll('[data-pick-scope]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeScope = btn.getAttribute('data-pick-scope');
        const cgAttr = btn.getAttribute('data-pick-cg');
        activeCaregiverId = cgAttr ? Number(cgAttr) : null;
        renderFamilyChatPage();
      });
    });

    container.querySelector('#chatComposerForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('chatTextInput');
      const content = input.value.trim();
      if (!content) return;
      input.value = '';
      try {
        await apiRequest('/api/chat/messages', {
          method: 'POST',
          body: {
            recipientScope: activeScope,
            targetCaregiverId: activeCaregiverId,
            messageType: 'text',
            content
          }
        });
        await fetchMessages(user, true);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelectorAll('[data-chat-sticker]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await apiRequest('/api/chat/messages', {
            method: 'POST',
            body: {
              recipientScope: activeScope,
              targetCaregiverId: activeCaregiverId,
              messageType: 'sticker',
              content: btn.getAttribute('data-chat-sticker')
            }
          });
          await fetchMessages(user, true);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelector('#chatShareReportBtn')?.addEventListener('click', async () => {
      const sel = document.getElementById('chatShareReportSelect');
      const reportId = Number(sel?.value || 0);
      if (!reportId) {
        showToast('Select a saved report to share.', 'error');
        return;
      }
      try {
        await apiRequest('/api/chat/messages', {
          method: 'POST',
          body: {
            recipientScope: activeScope,
            targetCaregiverId: activeCaregiverId,
            messageType: 'report_share',
            sharedReportId: reportId
          }
        });
        sel.value = '';
        showToast('Checkup report shared in chat.');
        await fetchMessages(user, true);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#voiceRecBtn')?.addEventListener('click', async () => {
      const lbl = document.getElementById('voiceRecLabel');
      const btn = document.getElementById('voiceRecBtn');
      if (mediaRecorder && mediaRecorder.state === 'recording') {
        mediaRecorder.stop();
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        showToast('Microphone recording is not supported on this browser.', 'error');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        recordingChunks = [];
        recordingStartedAt = Date.now();
        mediaRecorder = new MediaRecorder(stream);
        mediaRecorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) recordingChunks.push(ev.data);
        };
        mediaRecorder.onstop = async () => {
          stream.getTracks().forEach((tr) => tr.stop());
          if (btn) btn.classList.remove('btn-danger');
          if (lbl) lbl.textContent = 'Voice Note';

          const blob = new Blob(recordingChunks, { type: mediaRecorder.mimeType || 'audio/webm' });
          if (blob.size < 100) return;
          const durSec = Math.max(1, Math.round((Date.now() - recordingStartedAt) / 1000));
          const fd = new FormData();
          fd.append('audio', blob, `voice-${Date.now()}.webm`);
          fd.append('recipientScope', activeScope);
          if (activeCaregiverId) fd.append('targetCaregiverId', String(activeCaregiverId));
          fd.append('durationSec', String(durSec));

          try {
            await apiRequest('/api/chat/voice', { method: 'POST', body: fd });
            showToast('Voice note sent.');
            await fetchMessages(user, true);
          } catch (err) {
            showToast(err.message, 'error');
          }
        };

        mediaRecorder.start();
        if (btn) btn.classList.add('btn-danger');
        if (lbl) lbl.textContent = 'Stop & Send';
      } catch (err) {
        showToast(`Microphone access denied (${err.message}).`, 'error');
      }
    });
  } catch (err) {
    container.innerHTML = `<div class="alert-box alert-danger">${escapeHtml(err.message)}</div>`;
  }
}

initAppShell('family-chat', renderFamilyChatPage);
