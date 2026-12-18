const VALID_LANGUAGES = ['en', 'te', 'hi', 'ta', 'kn', 'ml', 'mr', 'bn'];
const VALID_THEMES = ['soft-lavender', 'modern-clinical', 'mint-healthcare', 'dark-premium'];
const VALID_VIEW_MODES = ['desktop', 'phone'];
const VALID_FOOD_INSTRUCTIONS = ['Before Food', 'After Food', 'With Food', 'Empty Stomach', 'Anytime'];
const VALID_MEAL_TYPES = ['breakfast', 'lunch', 'snacks', 'dinner'];
const VALID_MEAL_STATUSES = ['Pending', 'Yes', 'No'];

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function isValidPhone(phone) {
  return typeof phone === 'string' && /^[+\d\s()-]{7,25}$/.test(phone.trim());
}

function isStrongEnoughPassword(pw) {
  return typeof pw === 'string' && pw.length >= 8 && pw.length <= 128;
}

function sanitizeString(val, maxLen = 255) {
  if (val === null || val === undefined) return null;
  const str = String(val).trim();
  if (!str) return null;
  return str.slice(0, maxLen);
}

function parsePositiveInt(val) {
  const num = Number(val);
  return Number.isInteger(num) && num > 0 ? num : null;
}

module.exports = {
  VALID_LANGUAGES,
  VALID_THEMES,
  VALID_VIEW_MODES,
  VALID_FOOD_INSTRUCTIONS,
  VALID_MEAL_TYPES,
  VALID_MEAL_STATUSES,
  isValidEmail,
  isValidPhone,
  isStrongEnoughPassword,
  sanitizeString,
  parsePositiveInt
};
