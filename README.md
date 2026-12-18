# MediTrack Care – Smart Personal Healthcare Management Software

MediTrack Care is a full-stack personal healthcare management web application designed for patients—especially elderly individuals—and their caregivers to manage medication schedules, prescription verification, medicine reference information, reminders, simple meal check-ins, hydration, and personalized food/exercise suggestions.

---

## Architecture & Tech Stack

- **Frontend:** HTML5, CSS3 (CSS Custom Properties for 4 themes), Vanilla JavaScript (ES6+), Chart.js, Lucide Icons, Service Worker (`service-worker.js`)
- **Backend:** Node.js, Express.js, REST API, Multer, Tesseract.js (OCR), Web Push (`web-push`), `bcrypt`, `jsonwebtoken`, `express-rate-limit`, `helmet`
- **Database:** MySQL 8.0 (`mysql2` with prepared SQL statements, normalized relational schema, foreign keys, and constraints)

### Approved Modules (8 Modules Only)
1. **Dashboard** (`dashboard.html`) – Welcome banner, 4 dose count cards, Today's Doses actions, Chart.js Dose Status donut chart, Today's Meals check-ins, Upcoming Reminders
2. **Medication Schedule** (`medication.html`) – Scan Prescription (OCR + mandatory user verification), Scan Medicine Packaging (with safety notice), Manual Medicine Entry, Daily Timeline & Calendar Views
3. **Medicine Information** (`medicine-information.html`) – Verified educational medicine directory with uses, side effects, precautions, food interactions, storage, and trusted sources
4. **Reminders & Notifications** (`reminders.html`) – Upcoming reminders, Taken/Snooze/Skip/Missed actions, WhatsApp/Instagram-style push notification banner preview, Browser Notification / Service Worker support, Sound alert settings
5. **Food & Nutrition** (`nutrition.html`) – Simple Yes/No/Pending meal check-ins, 7-day meal history, water glass counter, and medically reviewed Food & Exercise Suggestions (Active Profile + 3 Demo Profiles)
6. **Caregivers** (`caregivers.html`) – Add/edit/remove caregivers, granular access permissions, and authorized caregiver patient switcher
7. **Patient Profile** (`profile.html`) – Personal medical details, conditions, allergies, dietary preferences, mobility limitations, and emergency contact
8. **Settings** (`settings.html`) – 4 visual themes (`Soft Lavender Care`, `Modern Clinical Blue`, `Mint Healthcare`, `Dark Premium Medical`), 8 Indian languages (`English`, `Telugu`, `Hindi`, `Tamil`, `Kannada`, `Malayalam`, `Marathi`, `Bengali`), Desktop/Phone (390px) view mode, sound alerts, notification permissions, and password change

---

## Prerequisites

- **Node.js** v18+ (tested on v20.18.0)
- **MySQL Server** 8.0+ running locally on port `3306`

---

## Exact Setup & Run Commands

### 1. Install Dependencies
```bash
cd meditrack-care/backend
npm install
```
*(Or from the root `meditrack-care` folder: `npm run install:all`)*

### 2. Configure Environment Variables
Copy `.env.example` to `.env` inside `backend/`:
```bash
cd meditrack-care/backend
copy .env.example .env
```
Edit `backend/.env` and set your MySQL credentials (`DB_USER`, `DB_PASSWORD`, `DB_NAME=meditrack_care`) and a strong `JWT_SECRET`.

*(Optional)* To enable Web Push VAPID delivery:
```bash
npx web-push generate-vapid-keys
```
Paste `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` into `backend/.env`. If left blank, the app honestly reports that server Web Push VAPID is unconfigured and uses Browser Notification API + the in-app push notification banner.

### 3. Initialize MySQL Database & Seed Sample Data
Option A — Using the Node initialization script (recommended; automatically generates verified `bcrypt` hashes for demo accounts):
```bash
cd meditrack-care/backend
npm run init-db
```

Option B — Using MySQL CLI directly:
```bash
mysql -u root -p < database/schema.sql
mysql -u root -p < database/seed.sql
```

### 4. Start the Backend Server (also serves the Frontend)
```bash
cd meditrack-care/backend
npm start
```
Then open your browser at:
**http://localhost:4000**

---

## Demonstration Accounts

All seeded accounts below are demonstration accounts with password **`Demo@1234`**:

| Role | Name | Email | Notes |
|---|---|---|---|
| **Patient** | Lakshmi Narayana | `lakshmi.patient@meditrack.demo` | Active diabetes, BP & thyroid schedules |
| **Caregiver** | Ananya Sharma | `ananya.caregiver@meditrack.demo` | Authorized caregiver for Lakshmi Narayana |
| **Patient** | Ramesh Kulkarni | `ramesh.patient@meditrack.demo` | Separate patient (used to verify authorization isolation) |

---

## Running Automated Tests

Ensure MySQL is running and `backend/.env` is configured, then run:
```bash
cd meditrack-care/backend
npm test
```

### Manual Verification Checklist
1. Log in as `lakshmi.patient@meditrack.demo` / `Demo@1234`.
2. Switch between all 4 themes in **Settings** and confirm persistence after reload/re-login.
3. Switch across all 8 Indian languages using the top bar or **Settings**.
4. Toggle **Desktop** and **Phone (390px)** view modes in the top bar without losing state.
5. Add a manual medicine in **Medication Schedule** and confirm it appears on **Dashboard**, **Reminders**, and **Medicine Information**.
6. Upload a prescription image in **Scan Prescription**, review OCR text/uncertain fields, and click **Verify & Save to Schedule**.
7. Test **Preview Push Notification** and **Send Test Notification** in **Reminders & Notifications**.
8. Toggle **Yes / No** meal check-ins on Dashboard, Food & Nutrition, and Notification Banner and verify synchronization.
9. Log in as `ananya.caregiver@meditrack.demo` and confirm caregiver permissions and unauthorized patient isolation.
