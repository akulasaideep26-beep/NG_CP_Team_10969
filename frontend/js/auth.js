// MediTrack Care – Login, Registration, Forgot Password & Reset Password

import { apiRequest, setStoredToken, getStoredToken, setActivePatientId } from './api.js';
import { LANGUAGES } from './translations.js';

const authAlert = document.getElementById('authAlert');
const loginSubmitBtn = document.getElementById('loginSubmitBtn');
const registerSubmitBtn = document.getElementById('registerSubmitBtn');
const regRoleSelect = document.getElementById('regRole');

let selectedLoginRole = 'patient';

const forms = {
  login: document.getElementById('loginForm'),
  register: document.getElementById('registerForm'),
  forgot: document.getElementById('forgotForm'),
  reset: document.getElementById('resetForm')
};

function updateRoleUI(role) {
  selectedLoginRole = role === 'caregiver' ? 'caregiver' : 'patient';

  document.querySelectorAll('[data-login-role]').forEach((btn) => {
    const active = btn.getAttribute('data-login-role') === selectedLoginRole;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });

  const emailInput = document.getElementById('loginEmail');
  if (emailInput) {
    emailInput.placeholder =
      selectedLoginRole === 'caregiver'
        ? 'caregiver@meditrack.demo or phone'
        : 'patient@example.com or phone';
  }

  const roleLabel = selectedLoginRole === 'caregiver' ? 'Caregiver & Doctor' : 'Patient';
  if (loginSubmitBtn) {
    loginSubmitBtn.textContent = `Sign In as ${roleLabel} →`;
  }
  if (registerSubmitBtn) {
    registerSubmitBtn.textContent = `Create Account as ${roleLabel} →`;
  }
  if (regRoleSelect && regRoleSelect.value !== selectedLoginRole) {
    regRoleSelect.value = selectedLoginRole;
  }
}

function showAuthAlert(msg, kind = 'info') {
  authAlert.className = `alert-box alert-${kind}`;
  authAlert.textContent = msg;
  authAlert.classList.remove('hidden');
}

function clearAuthAlert() {
  authAlert.classList.add('hidden');
}

function switchTab(tab) {
  clearAuthAlert();
  const normalizedTab = forms[tab] ? tab : 'login';
  const segmentedActive = normalizedTab === 'register' ? 'register' : 'login';

  document.querySelectorAll('.auth-seg-btn[data-auth-tab]').forEach((btn) => {
    const isActive = btn.getAttribute('data-auth-tab') === segmentedActive;
    btn.classList.toggle('active', isActive);
  });

  Object.entries(forms).forEach(([key, form]) => {
    if (form) form.classList.toggle('hidden', key !== normalizedTab);
  });
}

function populateLanguages() {
  const regLang = document.getElementById('regLang');
  const stored = localStorage.getItem('meditrack_lang') || 'en';
  const options = LANGUAGES.map(
    (l) => `<option value="${l.code}" ${l.code === stored ? 'selected' : ''}>${l.label}</option>`
  ).join('');

  if (regLang) {
    regLang.innerHTML = options;
    regLang.addEventListener('change', (e) => {
      localStorage.setItem('meditrack_lang', e.target.value);
    });
  }
}

async function checkExistingSession() {
  if (!getStoredToken()) return;
  try {
    await apiRequest('/api/auth/me', { skipAuthRedirect: true, includePatientQuery: false });
    window.location.href = '/dashboard.html';
  } catch {
    setStoredToken('');
  }
}

document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.getAttribute('data-auth-tab')));
});

document.getElementById('forgotPasswordLink')?.addEventListener('click', () => {
  switchTab('forgot');
});

document.querySelectorAll('[data-login-role]').forEach((btn) => {
  btn.addEventListener('click', () => {
    clearAuthAlert();
    updateRoleUI(btn.getAttribute('data-login-role'));
  });
});

regRoleSelect?.addEventListener('change', (e) => {
  updateRoleUI(e.target.value);
});

forms.login.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAuthAlert();
  try {
    const res = await apiRequest('/api/auth/login', {
      method: 'POST',
      skipAuthRedirect: true,
      includePatientQuery: false,
      body: {
        email: document.getElementById('loginEmail').value.trim(),
        password: document.getElementById('loginPassword').value,
        role: selectedLoginRole
      }
    });
    setStoredToken(res.token);
    if (res.user?.role === 'caregiver' && res.user?.assignedPatients?.length) {
      setActivePatientId(res.user.assignedPatients[0].patient_id);
    } else {
      setActivePatientId(null);
    }
    if (res.user?.preferences) {
      localStorage.setItem('meditrack_theme', res.user.preferences.theme || 'soft-lavender');
      localStorage.setItem('meditrack_lang', res.user.preferences.language || 'en');
    }
    window.location.href = '/dashboard.html';
  } catch (err) {
    showAuthAlert(err.message, 'danger');
  }
});

forms.register.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAuthAlert();
  try {
    const ageVal = document.getElementById('regAge').value;
    const res = await apiRequest('/api/auth/register', {
      method: 'POST',
      skipAuthRedirect: true,
      includePatientQuery: false,
      body: {
        fullName: document.getElementById('regFullName').value.trim(),
        email: document.getElementById('regEmail').value.trim(),
        phoneNumber: document.getElementById('regPhone').value.trim(),
        age: ageVal ? Number(ageVal) : null,
        role: document.getElementById('regRole').value,
        preferredLanguage: document.getElementById('regLang').value,
        password: document.getElementById('regPassword').value
      }
    });
    setStoredToken(res.token);
    localStorage.setItem('meditrack_lang', res.user?.preferences?.language || 'en');
    window.location.href = '/dashboard.html';
  } catch (err) {
    showAuthAlert(err.message, 'danger');
  }
});

forms.forgot.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAuthAlert();
  try {
    const res = await apiRequest('/api/auth/forgot-password', {
      method: 'POST',
      skipAuthRedirect: true,
      includePatientQuery: false,
      body: { email: document.getElementById('forgotEmail').value.trim() }
    });
    if (res.localResetToken) {
      document.getElementById('resetToken').value = res.localResetToken;
      showAuthAlert(`${res.message} Token: ${res.localResetToken}`, 'warning');
    } else {
      showAuthAlert(res.message, 'info');
    }
  } catch (err) {
    showAuthAlert(err.message, 'danger');
  }
});

forms.reset.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAuthAlert();
  try {
    const res = await apiRequest('/api/auth/reset-password', {
      method: 'POST',
      skipAuthRedirect: true,
      includePatientQuery: false,
      body: {
        token: document.getElementById('resetToken').value.trim(),
        newPassword: document.getElementById('resetNewPassword').value
      }
    });
    showAuthAlert(res.message, 'success');
    setTimeout(() => switchTab('login'), 1400);
  } catch (err) {
    showAuthAlert(err.message, 'danger');
  }
});

populateLanguages();
updateRoleUI('patient');
const initialTab = new URLSearchParams(window.location.search).get('tab');
if (initialTab && forms[initialTab]) {
  switchTab(initialTab);
}
if (window.lucide) window.lucide.createIcons();
checkExistingSession();
