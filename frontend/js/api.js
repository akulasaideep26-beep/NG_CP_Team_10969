// MediTrack Care – REST API Client Helper

export function getStoredToken() {
  return localStorage.getItem('meditrack_token') || '';
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem('meditrack_token', token);
  } else {
    localStorage.removeItem('meditrack_token');
  }
}

export function getActivePatientId() {
  const val = localStorage.getItem('meditrack_active_patient_id');
  return val ? Number(val) : null;
}

export function setActivePatientId(patientId) {
  if (patientId) {
    localStorage.setItem('meditrack_active_patient_id', String(patientId));
  } else {
    localStorage.removeItem('meditrack_active_patient_id');
  }
}

export async function apiRequest(path, options = {}) {
  const { method = 'GET', body = null, isFormData = false, skipAuthRedirect = false, includePatientQuery = true } = options;
  const useFormData = Boolean(isFormData || (typeof FormData !== 'undefined' && body instanceof FormData));

  let url = path;
  const activePatientId = getActivePatientId();
  if (includePatientQuery && activePatientId && !url.includes('patientId=')) {
    url += (url.includes('?') ? '&' : '?') + `patientId=${activePatientId}`;
  }

  const headers = {};
  const token = getStoredToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (!useFormData && body !== null) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    method,
    headers,
    credentials: 'include',
    body: useFormData ? body : body !== null ? JSON.stringify(body) : undefined
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (res.status === 401 && !skipAuthRedirect) {
    setStoredToken('');
    localStorage.removeItem('meditrack_user');
    if (!window.location.pathname.endsWith('index.html') && window.location.pathname !== '/') {
      window.location.href = '/index.html';
    }
  }

  if (!res.ok) {
    const errMsg = typeof data === 'object' && data?.error ? data.error : `Request failed (${res.status})`;
    const err = new Error(errMsg);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}
