const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');

process.env.PORT = '0';
const app = require('../server');
const { pool, testConnection } = require('../config/database');

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function api(baseUrl, pathStr, { method = 'GET', token = null, body = null, formData = null } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body && !formData) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${pathStr}`, {
    method,
    headers,
    body: formData ? formData : body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data = text;
  try {
    data = JSON.parse(text);
  } catch {
    // plain text
  }
  return { status: res.status, data };
}

async function runTests() {
  console.log('Checking MySQL connection...');
  await testConnection();

  const { server, baseUrl } = await startServer();
  console.log(`Test server started at ${baseUrl}`);

  try {
    // 1. Health check
    const health = await api(baseUrl, '/api/health');
    assert.strictEqual(health.status, 200, 'Health endpoint should return 200');
    assert.strictEqual(health.data.database, 'connected');
    console.log('✓ 1. Health & DB connection verified');

    // 2. Unauthenticated rejection
    const unauth = await api(baseUrl, '/api/dashboard');
    assert.strictEqual(unauth.status, 401, 'Unauthenticated access must return 401');
    console.log('✓ 2. Protected route rejects unauthenticated user');

    // 3. Login as seeded patient (Lakshmi Narayana) & verify dual-role enforcement
    const roleMismatch = await api(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'lakshmi.patient@meditrack.demo', password: 'Demo@1234', role: 'caregiver' }
    });
    assert.strictEqual(roleMismatch.status, 403, 'Role mismatch on login must return 403');

    const loginRes = await api(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'lakshmi.patient@meditrack.demo', password: 'Demo@1234', role: 'patient' }
    });
    assert.strictEqual(loginRes.status, 200, 'Demo patient login should succeed');
    const patientToken = loginRes.data.token;
    assert.ok(patientToken, 'JWT token must be issued');
    console.log('✓ 3. Dual-role login validation and JWT issuance succeeded');

    // 4. Register new patient & verify login
    const uniqueEmail = `testpatient_${Date.now()}@meditrack.demo`;
    const regRes = await api(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Test Elderly Patient',
        email: uniqueEmail,
        phoneNumber: '+91 90000 12345',
        age: 70,
        preferredLanguage: 'te',
        password: 'TestUser@123'
      }
    });
    assert.strictEqual(regRes.status, 201, 'Registration should return 201');
    assert.strictEqual(regRes.data.user.preferences.language, 'te');
    const regToken = regRes.data.token;
    console.log('✓ 4. User registration & language preference persisted');

    // 5. Dashboard loads real DB records (counts only, no adherence %)
    const dash = await api(baseUrl, '/api/dashboard', { token: patientToken });
    assert.strictEqual(dash.status, 200);
    assert.ok(typeof dash.data.summary.scheduledDoses === 'number');
    assert.ok(typeof dash.data.summary.missedDoses === 'number');
    assert.ok(typeof dash.data.summary.skippedDoses === 'number');
    assert.ok(Array.isArray(dash.data.todaysDoses));
    assert.ok(Array.isArray(dash.data.todaysMeals));
    assert.strictEqual(dash.data.todaysMeals.length, 4);
    console.log('✓ 5. Dashboard loads real database summary counts, doses, and 4 meals');

    // 6. Manual medicine entry saves & updates dashboard + reminders
    const createMed = await api(baseUrl, '/api/medications', {
      method: 'POST',
      token: patientToken,
      body: {
        medicineName: 'Paracetamol',
        brand: 'Dolo 650',
        strength: '650 mg',
        dosage: '1 tablet',
        frequency: 'Once Daily',
        afternoonTiming: '15:00',
        foodInstruction: 'After Food',
        durationDays: 5,
        doctorInstructions: 'Take only if mild fever or body ache'
      }
    });
    assert.strictEqual(createMed.status, 201);
    const createdSchedId = createMed.data.medication.id;

    const dashAfterAdd = await api(baseUrl, '/api/dashboard', { token: patientToken });
    assert.ok(
      dashAfterAdd.data.todaysDoses.some((d) => d.schedule_id === createdSchedId),
      'Newly added medication must appear in Dashboard Todays Doses'
    );
    console.log('✓ 6. Manual medicine saved to MySQL and reflected on Dashboard');

    // 7. Dose action updates status (Taken -> Snooze 10m -> Skip -> Undo)
    const addedDose = dashAfterAdd.data.todaysDoses.find((d) => d.schedule_id === createdSchedId);
    const takeRes = await api(baseUrl, `/api/medication-logs/${addedDose.id}`, {
      method: 'PUT',
      token: patientToken,
      body: { action: 'taken' }
    });
    assert.strictEqual(takeRes.status, 200);
    assert.strictEqual(takeRes.data.doseLog.status, 'Taken');

    const snoozeRes = await api(baseUrl, `/api/medication-logs/${addedDose.id}`, {
      method: 'PUT',
      token: patientToken,
      body: { action: 'snooze', snoozeMinutes: 10 }
    });
    assert.strictEqual(snoozeRes.status, 200);
    assert.strictEqual(snoozeRes.data.doseLog.status, 'Snoozed');
    assert.ok(snoozeRes.data.doseLog.snooze_until);

    const skipRes = await api(baseUrl, `/api/medication-logs/${addedDose.id}`, {
      method: 'PUT',
      token: patientToken,
      body: { action: 'skip' }
    });
    assert.strictEqual(skipRes.status, 200);
    assert.strictEqual(skipRes.data.doseLog.status, 'Skipped');
    assert.ok(skipRes.data.doseLog.skipped_at);

    const undoRes = await api(baseUrl, `/api/medication-logs/${addedDose.id}`, {
      method: 'PUT',
      token: patientToken,
      body: { action: 'undo' }
    });
    assert.strictEqual(undoRes.data.doseLog.status, 'Pending');
    console.log('✓ 7. Dose Taken, Snooze (10m), Skip & Undo actions update MySQL medication_logs');

    // Clean up test medication
    const delMed = await api(baseUrl, `/api/medications/${createdSchedId}`, {
      method: 'DELETE',
      token: patientToken
    });
    assert.strictEqual(delMed.status, 200);

    // 8. Strict OCR rejection for non-prescription & non-medicine images + valid PDF upload
    const pngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const pngBuf = Buffer.from(pngBase64, 'base64');

    const invalidRxFd = new FormData();
    invalidRxFd.append('document', new Blob([pngBuf], { type: 'image/png' }), 'blank-selfie.png');
    const invalidRxRes = await api(baseUrl, '/api/prescriptions/scan', {
      method: 'POST',
      token: patientToken,
      formData: invalidRxFd
    });
    assert.strictEqual(invalidRxRes.status, 422, 'Blank/non-medical image must be rejected by /api/prescriptions/scan');
    assert.strictEqual(invalidRxRes.data.rejected, true);

    const invalidPkgFd = new FormData();
    invalidPkgFd.append('image', new Blob([pngBuf], { type: 'image/png' }), 'blank-pkg.png');
    const invalidPkgRes = await api(baseUrl, '/api/medicines/scan-package', {
      method: 'POST',
      token: patientToken,
      formData: invalidPkgFd
    });
    assert.strictEqual(invalidPkgRes.status, 422, 'Blank/non-medicine image must be rejected by /api/medicines/scan-package');
    assert.strictEqual(invalidPkgRes.data.rejected, true);

    const pdfBuf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
    const pdfFd = new FormData();
    pdfFd.append('document', new Blob([pdfBuf], { type: 'application/pdf' }), 'test-rx.pdf');
    pdfFd.append('sourceType', 'prescription_scan');
    const uploadRes = await api(baseUrl, '/api/prescriptions/upload', {
      method: 'POST',
      token: patientToken,
      formData: pdfFd
    });
    assert.strictEqual(uploadRes.status, 201);
    assert.strictEqual(uploadRes.data.requiresUserVerification, true);
    assert.ok(uploadRes.data.prescriptionId);
    console.log('✓ 8. Strict non-medical image rejection & prescription upload verified');

    // 9. Medicine Information & Unavailable fallback
    const medInfoOk = await api(baseUrl, '/api/medicine-information/1', { token: patientToken });
    assert.strictEqual(medInfoOk.status, 200);
    assert.strictEqual(medInfoOk.data.available, true);

    const medInfoMissing = await api(baseUrl, '/api/medicine-information/UnknownFakeDrugXYZ', { token: patientToken });
    assert.strictEqual(medInfoMissing.status, 200);
    assert.strictEqual(medInfoMissing.data.available, false);
    assert.strictEqual(medInfoMissing.data.message, 'Medicine information is currently unavailable.');
    console.log('✓ 9. Medicine Information & unavailable fallback verified');

    // 10. Meal check-in sync & Pending preservation + Water counter (using newly registered user)
    const mealUpdate = await api(baseUrl, '/api/meals/checkin', {
      method: 'POST',
      token: regToken,
      body: { mealType: 'lunch', status: 'Yes' }
    });
    assert.strictEqual(mealUpdate.status, 200);
    assert.strictEqual(mealUpdate.data.mealCheckin.status, 'Yes');

    const mealsGet = await api(baseUrl, '/api/meals', { token: regToken });
    assert.strictEqual(mealsGet.data.sevenDayHistory.length, 7);
    const dinnerToday = mealsGet.data.todayMeals.find((m) => m.meal_type === 'dinner');
    assert.strictEqual(dinnerToday.status, 'Pending', 'Unanswered meals must stay Pending');

    const waterPlus = await api(baseUrl, '/api/water', {
      method: 'POST',
      token: regToken,
      body: { delta: 1 }
    });
    assert.strictEqual(waterPlus.status, 200);
    console.log('✓ 10. Meal check-in sync, 7-day history, Pending state & Water counter verified');

    // 11. Personalized Food & Exercise Suggestions
    const foodSug = await api(baseUrl, '/api/suggestions/food?profile=diabetes_bp', { token: patientToken });
    assert.strictEqual(foodSug.status, 200);
    assert.ok(foodSug.data.suggestions.length > 0);
    const exSug = await api(baseUrl, '/api/suggestions/exercise?profile=thyroid_gastric', { token: patientToken });
    assert.strictEqual(exSug.status, 200);
    assert.ok(exSug.data.suggestions.length > 0);
    console.log('✓ 11. Personalized Food & Exercise suggestion filtering verified');

    // 12. Caregiver Authorization & Unauthorized Isolation (403 checks)
    const cgLogin = await api(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'ananya.caregiver@meditrack.demo', password: 'Demo@1234' }
    });
    assert.strictEqual(cgLogin.status, 200);
    const cgToken = cgLogin.data.token;

    // Caregiver CAN read patient 1 (Lakshmi)
    const cgAuthorizedDash = await api(baseUrl, '/api/dashboard?patientId=1', { token: cgToken });
    assert.strictEqual(cgAuthorizedDash.status, 200);

    // Caregiver CANNOT read patient 2 (Ramesh) -> 403
    const cgUnauthDash = await api(baseUrl, '/api/dashboard?patientId=2', { token: cgToken });
    assert.strictEqual(cgUnauthDash.status, 403, 'Unauthorized caregiver access must return 403');

    // Patient 1 CANNOT read Patient 2 -> 403
    const crossPatient = await api(baseUrl, '/api/dashboard?patientId=2', { token: patientToken });
    assert.strictEqual(crossPatient.status, 403, 'Cross-patient access must return 403');
    console.log('✓ 12. Caregiver authorization & cross-patient isolation (403) verified');

    // 13. Settings persistence across login (including alarmVolume & mealTimes)
    const saveSettings = await api(baseUrl, '/api/settings', {
      method: 'PUT',
      token: patientToken,
      body: {
        theme: 'mint-healthcare',
        language: 'hi',
        viewMode: 'phone',
        soundAlertsEnabled: true,
        alarmVolume: 90,
        mealTimes: { breakfast: '08:15', lunch: '13:15', snacks: '17:15', dinner: '20:15' }
      }
    });
    assert.strictEqual(saveSettings.status, 200);
    const meCheck = await api(baseUrl, '/api/auth/me', { token: patientToken });
    assert.strictEqual(meCheck.data.user.preferences.theme, 'mint-healthcare');
    assert.strictEqual(meCheck.data.user.preferences.language, 'hi');
    assert.strictEqual(meCheck.data.user.preferences.viewMode, 'phone');
    assert.strictEqual(meCheck.data.user.preferences.alarmVolume, 90);
    assert.strictEqual(meCheck.data.user.preferences.mealTimes.lunch, '13:15');

    // Restore default Soft Lavender Care theme for demo user
    await api(baseUrl, '/api/settings', {
      method: 'PUT',
      token: patientToken,
      body: {
        theme: 'soft-lavender',
        language: 'en',
        viewMode: 'desktop',
        alarmVolume: 80,
        mealTimes: { breakfast: '08:00', lunch: '13:00', snacks: '17:00', dinner: '20:00' }
      }
    });
    console.log('✓ 13. Theme, language, view-mode, alarmVolume & mealTimes persistence verified');

    // 14. Notification test endpoint
    const testNotif = await api(baseUrl, '/api/notifications/test', {
      method: 'POST',
      token: patientToken,
      body: { medicineName: 'Metformin 500 mg', dosage: '1 tablet', scheduledTime: '20:30' }
    });
    assert.strictEqual(testNotif.status, 200);
    assert.ok(testNotif.data.notificationId);
    console.log('✓ 14. Notification test endpoint verified');

    console.log('\nALL BACKEND API & SECURITY TESTS PASSED!');
  } finally {
    server.close();
    await pool.end();
  }
}

runTests().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
