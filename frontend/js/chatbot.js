// MediTrack Care – Integrated MediTrack AI Assistant Widget

import { apiRequest } from './api.js';

let chatbotMounted = false;
let chatHistory = [
  {
    sender: 'assistant',
    text: 'Hello! I am the MediTrack AI Assistant. Ask me about your medication schedule, caregiver permissions, 1-minute multilingual voice alarms, checkup reports, or navigating any feature.',
    actions: []
  }
];

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderChatMessages(container) {
  if (!container) return;
  container.innerHTML = chatHistory
    .map(
      (msg) => `
      <div class="chatbot-msg ${msg.sender === 'user' ? 'chatbot-msg-user' : 'chatbot-msg-bot'}">
        <div>${escapeHtml(msg.text)}</div>
        ${
          Array.isArray(msg.actions) && msg.actions.length
            ? `<div class="chatbot-actions-row">
                ${msg.actions
                  .map(
                    (a) =>
                      `<a href="${escapeHtml(a.href)}" class="btn btn-pill btn-soft" style="font-size:0.74rem;min-height:32px;padding:4px 10px;">${escapeHtml(a.label)} →</a>`
                  )
                  .join('')}
              </div>`
            : ''
        }
      </div>`
    )
    .join('');
  container.scrollTop = container.scrollHeight;
}

export function initChatbotWidget() {
  if (chatbotMounted || document.getElementById('meditrackChatbotRoot')) return;
  chatbotMounted = true;

  const root = document.createElement('div');
  root.id = 'meditrackChatbotRoot';
  root.className = 'chatbot-root';
  root.innerHTML = `
    <div id="chatbotPanel" class="chatbot-panel hidden" role="dialog" aria-label="MediTrack AI Assistant">
      <div class="chatbot-header">
        <div style="display:flex;align-items:center;gap:10px;">
          <span class="chatbot-bot-badge">AI</span>
          <div>
            <div style="font-weight:700;font-size:0.92rem;">MediTrack AI Assistant</div>
            <div style="font-size:0.72rem;opacity:0.86;">Schedule, Caregivers &amp; Voice Alarm Help</div>
          </div>
        </div>
        <button type="button" id="closeChatbotBtn" class="btn btn-sm btn-ghost" style="color:#fff;" aria-label="Close Assistant">✕</button>
      </div>
      <div id="chatbotMessages" class="chatbot-messages"></div>
      <div class="chatbot-chips">
        <button type="button" class="chatbot-chip" data-chip="What tablets are pending today?">Pending doses?</button>
        <button type="button" class="chatbot-chip" data-chip="How do voice reminders work?">Voice reminders</button>
        <button type="button" class="chatbot-chip" data-chip="How do caregiver permissions work?">Caregiver privacy</button>
      </div>
      <form id="chatbotForm" class="chatbot-input-row">
        <input type="text" id="chatbotInput" class="form-control" placeholder="Ask MediTrack AI..." autocomplete="off" style="min-height:40px;" />
        <button type="submit" class="btn btn-primary" style="min-height:40px;padding:0 14px;">Send</button>
      </form>
    </div>
    <button type="button" id="chatbotFabBtn" class="chatbot-fab" aria-label="Open MediTrack AI Assistant" title="MediTrack AI Assistant">
      <i data-lucide="bot" style="width:22px;height:22px;"></i>
      <span>AI Help</span>
    </button>
  `;

  document.body.appendChild(root);

  const panel = root.querySelector('#chatbotPanel');
  const msgContainer = root.querySelector('#chatbotMessages');
  const form = root.querySelector('#chatbotForm');
  const input = root.querySelector('#chatbotInput');

  renderChatMessages(msgContainer);

  root.querySelector('#chatbotFabBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    panel.classList.toggle('hidden');
    if (!panel.classList.contains('hidden')) {
      input?.focus();
    }
  });

  root.querySelector('#closeChatbotBtn')?.addEventListener('click', () => {
    panel.classList.add('hidden');
  });

  async function submitQuestion(text) {
    const clean = text.trim();
    if (!clean) return;
    chatHistory.push({ sender: 'user', text: clean, actions: [] });
    chatHistory.push({ sender: 'assistant', text: 'Checking your MediTrack details...', actions: [] });
    renderChatMessages(msgContainer);

    try {
      const res = await apiRequest('/api/chatbot/ask', {
        method: 'POST',
        body: { message: clean }
      });
      chatHistory[chatHistory.length - 1] = {
        sender: 'assistant',
        text: res.reply || 'I can help you navigate your schedule, caregiver controls, and reminders.',
        actions: res.actions || []
      };
    } catch (err) {
      chatHistory[chatHistory.length - 1] = {
        sender: 'assistant',
        text: `Unable to reach assistant right now (${err.message}).`,
        actions: []
      };
    }
    renderChatMessages(msgContainer);
  }

  root.querySelectorAll('[data-chip]').forEach((chip) => {
    chip.addEventListener('click', () => {
      submitQuestion(chip.getAttribute('data-chip'));
    });
  });

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = input.value;
    input.value = '';
    submitQuestion(q);
  });

  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}
