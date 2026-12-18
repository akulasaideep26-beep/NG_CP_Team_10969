const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const { apiLimiter } = require('./middleware/rateLimiter');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { testConnection } = require('./config/database');
const { ensureSchema } = require('./utils/ensureSchema');

const authRoutes = require('./routes/authRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const medicationRoutes = require('./routes/medicationRoutes');
const medicationLogRoutes = require('./routes/medicationLogRoutes');
const medicineRoutes = require('./routes/medicineRoutes');
const prescriptionRoutes = require('./routes/prescriptionRoutes');
const medicineInfoRoutes = require('./routes/medicineInfoRoutes');
const reminderRoutes = require('./routes/reminderRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const mealRoutes = require('./routes/mealRoutes');
const waterRoutes = require('./routes/waterRoutes');
const suggestionRoutes = require('./routes/suggestionRoutes');
const caregiverRoutes = require('./routes/caregiverRoutes');
const profileRoutes = require('./routes/profileRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const reportRoutes = require('./routes/reportRoutes');
const chatRoutes = require('./routes/chatRoutes');
const chatbotRoutes = require('./routes/chatbotRoutes');

const app = express();
const PORT = Number(process.env.PORT || 4000);
const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-eval'", 'blob:'],
        workerSrc: ["'self'", 'blob:'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'", 'blob:'],
        connectSrc: ["'self'", 'blob:', 'data:']
      }
    }
  })
);

app.use(
  cors({
    origin: process.env.APP_ORIGIN || `http://localhost:${PORT}`,
    credentials: true
  })
);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(cookieParser());
app.use('/api', apiLimiter);
app.use('/api', async (_req, _res, next) => {
  try {
    await ensureSchema();
    next();
  } catch (err) {
    next(err);
  }
});

// Health check
app.get('/api/health', async (_req, res) => {
  try {
    await testConnection();
    res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    res.status(503).json({ status: 'degraded', database: 'disconnected', message: err.message });
  }
});

// REST API Routes
app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/medications', medicationRoutes);
app.use('/api/medication-logs', medicationLogRoutes);
app.use('/api/medicines', medicineRoutes);
app.use('/api/prescriptions', prescriptionRoutes);
app.use('/api/medicine-information', medicineInfoRoutes);
app.use('/api/reminders', reminderRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/meals', mealRoutes);
app.use('/api/water', waterRoutes);
app.use('/api/suggestions', suggestionRoutes);
app.use('/api/caregivers', caregiverRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/chatbot', chatbotRoutes);

// Serve local vendor scripts (Chart.js, Lucide, Tesseract.js) cleanly without CDN failures
app.use('/vendor/chartjs', express.static(path.join(__dirname, 'node_modules', 'chart.js', 'dist')));
app.use('/vendor/lucide', express.static(path.join(__dirname, 'node_modules', 'lucide', 'dist', 'umd')));
app.use('/vendor/tesseract', express.static(path.join(__dirname, 'node_modules', 'tesseract.js', 'dist')));

// Serve Landing Page at root while keeping /index.html as Sign In / Registration
app.get('/', (_req, res) => {
  res.sendFile(path.join(FRONTEND_DIR, 'landing.html'));
});

// Serve uploaded medicine packaging photos, profile avatars, and family chat voice notes (never expose private prescription scans or checkup reports publicly!)
app.use('/uploads/medicines', express.static(path.join(__dirname, 'uploads', 'medicines')));
app.use('/uploads/avatars', express.static(path.join(__dirname, 'uploads', 'avatars')));
app.use('/uploads/voice', express.static(path.join(__dirname, 'uploads', 'voice')));

// Serve frontend static files (never expose backend/uploads publicly!)
app.get('/login.html', (_req, res) => {
  res.sendFile(path.join(FRONTEND_DIR, 'index.html'));
});
app.use(express.static(FRONTEND_DIR));

app.use(notFoundHandler);
app.use(errorHandler);

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`MediTrack Care server running at http://localhost:${PORT}`);
  });
}

module.exports = app;
