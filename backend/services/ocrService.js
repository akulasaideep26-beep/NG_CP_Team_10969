const fs = require('fs');
const Tesseract = require('tesseract.js');
const { query } = require('../config/database');
const { formatDateYYYYMMDD, addDays } = require('../utils/dateUtils');

const KNOWN_STRENGTH_RE = /\b(\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|units?))\b/i;
const DOSAGE_RE = /\b(\d+(?:\.\d+)?\s*(?:tablet|tab|tablets|tabs|capsule|cap|capsules|caps|drop|drops|ml|tsp|puff|puffs))\b/i;
const DURATION_RE = /\b(\d+)\s*(?:days?|d)\b/i;
const WEEKS_RE = /\b(\d+)\s*weeks?\b/i;
const MONTHS_RE = /\b(\d+)\s*months?\b/i;
const TIME_RE = /\b([01]?\d|2[0-3]):([0-5]\d)\b/g;

const CLINICAL_HEADER_RE = /\b(rx|prescription|clinic|hospital|medical|doctor|dr\.?|physician|mbbs|md|patient|diagnosis|reg\.?\s*no|consult)\b/i;
const MED_FORM_RE = /\b(tab\.?|tablet|tablets|cap\.?|capsule|capsules|syp\.?|syrup|inj\.?|drops|ointment|cream|mg|mcg|iu)\b/i;
const REGIMEN_RE = /\b(1-0-1|1-1-1|1-0-0|0-0-1|0-1-0|od|bd|tds|hs|sos|before\s*food|after\s*food|with\s*food|empty\s*stomach|once\s*daily|twice\s*daily|thrice\s*daily|days?|morning|afternoon|night|bedtime)\b/i;
const PACKAGE_RE = /\b(tablets?|capsules?|composition|each\s+film|coated|uncoated|mfg|exp|batch|b\.?no|mrp|pharma|laboratories|ip|bp|usp|schedule\s+h|store\s+in|keep\s+out|dosage|azithromycin|paracetamol|metformin|amlodipine|atorvastatin|pantoprazole|levothyroxine)\b/i;

const KNOWN_MANUFACTURERS = [
  'Cipla', 'Sun Pharma', 'Lupin', 'Dr. Reddy', 'Abbott', 'GSK', 'Torrent',
  'Mankind', 'Intas', 'Zydus', 'Alkem', 'Aristo', 'Micro Labs', 'USV', 'Pfizer', 'Sanofi'
];

const COMMON_CLINICAL_MEDICINES = [
  {
    name: 'Azithromycin',
    generic: 'Azithromycin Dihydrate',
    brands: ['Azicip', 'Azee', 'Azithral', 'Zithromax'],
    defaultStrength: '500 mg',
    defaultDosage: '1 Tablet',
    defaultFrequency: 'Once Daily',
    defaultFood: 'After Food',
    defaultMorning: '09:00',
    defaultAfternoon: '',
    defaultNight: '',
    defaultDuration: 5,
    isAntibiotic: true,
    defaultUses: 'Macrolide antibiotic prescribed for respiratory, ear, throat, and skin bacterial infections.',
    defaultFoodInfo: 'May be taken after food to minimize stomach upset; take at the same time daily.',
    defaultSideEffects: 'Mild nausea, loose stools, abdominal cramping, or headache.',
    defaultPrecautions: 'Complete the full prescribed antibiotic course even if symptoms improve early. Inform your doctor of heart rhythm or liver conditions.'
  },
  {
    name: 'Paracetamol',
    generic: 'Acetaminophen',
    brands: ['Dolo 650', 'Dolo', 'Crocin', 'Calpol', 'Tylenol'],
    defaultStrength: '650 mg',
    defaultDosage: '1 Tablet',
    defaultFrequency: 'Twice Daily',
    defaultFood: 'After Food',
    defaultMorning: '09:00',
    defaultAfternoon: '',
    defaultNight: '21:00',
    defaultDuration: 5,
    defaultUses: 'Analgesic and antipyretic commonly used for fever and mild-to-moderate body ache.',
    defaultFoodInfo: 'May be taken with or after food; avoid alcohol while using regularly.',
    defaultSideEffects: 'Well tolerated at prescribed doses; rare skin rash or mild gastric discomfort.',
    defaultPrecautions: 'Do not exceed maximum daily paracetamol dose across combination medicines; consult a doctor if liver disease exists.'
  },
  {
    name: 'Metformin',
    generic: 'Metformin Hydrochloride',
    brands: ['Glycomet', 'Glucophage', 'Obimet'],
    defaultStrength: '500 mg',
    defaultDosage: '1 Tablet',
    defaultFrequency: 'Twice Daily',
    defaultFood: 'After Food',
    defaultMorning: '09:00',
    defaultAfternoon: '',
    defaultNight: '21:00',
    defaultDuration: 30,
    defaultUses: 'Helps control blood glucose levels in adults with Type 2 diabetes.',
    defaultFoodInfo: 'Take with or immediately after meals to reduce stomach discomfort.',
    defaultSideEffects: 'Mild nausea, stomach upset, metallic taste, or loose stools initially.',
    defaultPrecautions: 'Stay hydrated and inform your doctor prior to contrast imaging procedures or if severe vomiting occurs.'
  },
  {
    name: 'Amlodipine',
    generic: 'Amlodipine Besylate',
    brands: ['Amlong', 'Norvasc', 'Stamlo'],
    defaultStrength: '5 mg',
    defaultDosage: '1 Tablet',
    defaultFrequency: 'Once Daily',
    defaultFood: 'After Food',
    defaultMorning: '09:00',
    defaultAfternoon: '',
    defaultNight: '',
    defaultDuration: 30,
    defaultUses: 'Calcium channel blocker used to manage high blood pressure and angina.',
    defaultFoodInfo: 'Can be taken with or after food at a consistent time each morning.',
    defaultSideEffects: 'Mild ankle swelling, flushing, or dizziness when standing up rapidly.',
    defaultPrecautions: 'Rise slowly from sitting or lying positions and do not stop abruptly without medical advice.'
  },
  {
    name: 'Levothyroxine',
    generic: 'Levothyroxine Sodium',
    brands: ['Thyronorm', 'Eltroxin', 'Synthroid'],
    defaultStrength: '50 mcg',
    defaultDosage: '1 Tablet',
    defaultFrequency: 'Once Daily',
    defaultFood: 'Empty Stomach',
    defaultMorning: '06:30',
    defaultAfternoon: '',
    defaultNight: '',
    defaultDuration: 30,
    defaultUses: 'Thyroid hormone replacement therapy for hypothyroidism.',
    defaultFoodInfo: 'Take on an empty stomach with plain water 30–60 minutes before breakfast.',
    defaultSideEffects: 'Uncommon at proper doses; excess dose may cause palpitations, tremor, or restlessness.',
    defaultPrecautions: 'Keep at least 4 hours apart from calcium or iron supplements and keep brand consistent.'
  },
  {
    name: 'Pantoprazole',
    generic: 'Pantoprazole Sodium',
    brands: ['Pan 40', 'Pan', 'Pantocid', 'Protonix'],
    defaultStrength: '40 mg',
    defaultDosage: '1 Tablet',
    defaultFrequency: 'Once Daily',
    defaultFood: 'Before Food',
    defaultMorning: '07:30',
    defaultAfternoon: '',
    defaultNight: '',
    defaultDuration: 15,
    defaultUses: 'Proton pump inhibitor that reduces excess stomach acid in GERD and gastritis.',
    defaultFoodInfo: 'Typically taken 30–60 minutes before breakfast on an empty stomach.',
    defaultSideEffects: 'Mild headache, gas, or occasional mild nausea.',
    defaultPrecautions: 'Long-term continuous use should be reviewed periodically by your physician.'
  },
  {
    name: 'Atorvastatin',
    generic: 'Atorvastatin Calcium',
    brands: ['Atorva', 'Lipitor', 'Tonact'],
    defaultStrength: '10 mg',
    defaultDosage: '1 Tablet',
    defaultFrequency: 'Once Daily',
    defaultFood: 'After Food',
    defaultMorning: '',
    defaultAfternoon: '',
    defaultNight: '21:00',
    defaultDuration: 30,
    defaultUses: 'Statin prescribed to lower LDL cholesterol and triglycerides.',
    defaultFoodInfo: 'Take at the same time each evening after food; avoid excess grapefruit juice.',
    defaultSideEffects: 'Mild muscle ache, slight headache, or digestive upset.',
    defaultPrecautions: 'Report unexplained muscle pain, tenderness, or dark urine promptly.'
  },
  {
    name: 'Vitamin D3',
    generic: 'Cholecalciferol',
    brands: ['Uprise-D3', 'Calcirol', 'D-Rise'],
    defaultStrength: '1000 IU',
    defaultDosage: '1 Capsule',
    defaultFrequency: 'Once Daily',
    defaultFood: 'With Food',
    defaultMorning: '',
    defaultAfternoon: '14:00',
    defaultNight: '',
    defaultDuration: 30,
    defaultUses: 'Supports bone health, calcium absorption, and Vitamin D sufficiency.',
    defaultFoodInfo: 'Best absorbed with a main meal containing healthy fats.',
    defaultSideEffects: 'Usually well tolerated; avoid exceeding prescribed high-dose schedules.',
    defaultPrecautions: 'Do not take high-dose weekly capsules daily.'
  },
  {
    name: 'Telmisartan',
    generic: 'Telmisartan',
    brands: ['Telma', 'Telsartan', 'Micardis'],
    defaultStrength: '40 mg',
    defaultDosage: '1 Tablet',
    defaultFrequency: 'Once Daily',
    defaultFood: 'After Food',
    defaultMorning: '09:00',
    defaultAfternoon: '',
    defaultNight: '',
    defaultDuration: 30,
    defaultUses: 'ARB antihypertensive used to manage blood pressure.',
    defaultFoodInfo: 'Can be taken with or after food consistently every day.',
    defaultSideEffects: 'Mild dizziness or fatigue initially.',
    defaultPrecautions: 'Monitor blood pressure regularly and avoid potassium supplements unless advised.'
  },
  {
    name: 'Glimepiride',
    generic: 'Glimepiride',
    brands: ['Amaryl', 'Glimestar'],
    defaultStrength: '2 mg',
    defaultDosage: '1 Tablet',
    defaultFrequency: 'Once Daily',
    defaultFood: 'Before Food',
    defaultMorning: '08:00',
    defaultAfternoon: '',
    defaultNight: '',
    defaultDuration: 30,
    defaultUses: 'Helps stimulate insulin release for Type 2 diabetes control.',
    defaultFoodInfo: 'Take shortly before breakfast or first main meal; never skip meals afterward.',
    defaultSideEffects: 'Low blood sugar symptoms (sweating, shakiness) if a meal is delayed.',
    defaultPrecautions: 'Keep a quick source of glucose handy and monitor blood sugar as advised.'
  },
  {
    name: 'Aspirin',
    generic: 'Acetylsalicylic Acid',
    brands: ['Ecosprin', 'Disprin'],
    defaultStrength: '75 mg',
    defaultDosage: '1 Tablet',
    defaultFrequency: 'Once Daily',
    defaultFood: 'After Food',
    defaultMorning: '',
    defaultAfternoon: '14:00',
    defaultNight: '',
    defaultDuration: 30,
    defaultUses: 'Low-dose antiplatelet prescribed for cardiovascular protection.',
    defaultFoodInfo: 'Take after food with water to minimize stomach irritation.',
    defaultSideEffects: 'Mild heartburn or easy bruising.',
    defaultPrecautions: 'Inform your doctor before dental or surgical procedures or if dark stools occur.'
  },
  {
    name: 'Rosuvastatin',
    generic: 'Rosuvastatin Calcium',
    brands: ['Rosuvas', 'Crestor', 'Rozavel'],
    defaultStrength: '10 mg',
    defaultDosage: '1 Tablet',
    defaultFrequency: 'Once Daily',
    defaultFood: 'After Food',
    defaultMorning: '',
    defaultAfternoon: '',
    defaultNight: '21:00',
    defaultDuration: 30,
    defaultUses: 'Cholesterol-lowering statin supporting cardiovascular health.',
    defaultFoodInfo: 'Can be taken after dinner at the same time daily.',
    defaultSideEffects: 'Mild muscle stiffness or headache.',
    defaultPrecautions: 'Report persistent muscle weakness or pain to your clinician.'
  },
  {
    name: 'Omeprazole',
    generic: 'Omeprazole',
    brands: ['Omez', 'Prilosec'],
    defaultStrength: '20 mg',
    defaultDosage: '1 Capsule',
    defaultFrequency: 'Once Daily',
    defaultFood: 'Before Food',
    defaultMorning: '07:30',
    defaultAfternoon: '',
    defaultNight: '',
    defaultDuration: 15,
    defaultUses: 'Reduces excess stomach acid for acidity and reflux.',
    defaultFoodInfo: 'Take 30 minutes before breakfast.',
    defaultSideEffects: 'Mild headache or abdominal gas.',
    defaultPrecautions: 'Swallow capsule whole without crushing.'
  },
  {
    name: 'Amoxicillin',
    generic: 'Amoxicillin',
    brands: ['Mox', 'Augmentin', 'Novamox'],
    defaultStrength: '500 mg',
    defaultDosage: '1 Capsule',
    defaultFrequency: 'Twice Daily',
    defaultFood: 'After Food',
    defaultMorning: '09:00',
    defaultAfternoon: '',
    defaultNight: '21:00',
    defaultDuration: 5,
    isAntibiotic: true,
    defaultUses: 'Penicillin antibiotic prescribed for bacterial infections.',
    defaultFoodInfo: 'Take after food to minimize stomach upset.',
    defaultSideEffects: 'Mild nausea or loose stools.',
    defaultPrecautions: 'Check penicillin allergy history before taking and complete the full course.'
  },
  {
    name: 'Cetirizine',
    generic: 'Cetirizine Hydrochloride',
    brands: ['Cetzine', 'Zyrtec', 'Okacet'],
    defaultStrength: '10 mg',
    defaultDosage: '1 Tablet',
    defaultFrequency: 'Once Daily',
    defaultFood: 'After Food',
    defaultMorning: '',
    defaultAfternoon: '',
    defaultNight: '21:00',
    defaultDuration: 5,
    defaultUses: 'Antihistamine for sneezing, itching, and seasonal allergies.',
    defaultFoodInfo: 'Usually taken in the evening after dinner with or without food.',
    defaultSideEffects: 'Mild drowsiness or dry mouth.',
    defaultPrecautions: 'Use caution when driving or operating machinery if drowsy.'
  }
];

function applyDefaultTimingsFromFrequency(frequency, foodInstruction, explicit = {}) {
  let morning = explicit.morning || '';
  let afternoon = explicit.afternoon || '';
  let night = explicit.night || '';
  if (morning || afternoon || night) {
    return { morning, afternoon, night };
  }
  const freq = String(frequency || 'Once Daily').toLowerCase();
  if (freq.includes('thrice') || freq.includes('3')) {
    return { morning: '09:00', afternoon: '14:00', night: '21:00' };
  }
  if (freq.includes('twice') || freq.includes('2')) {
    return { morning: '09:00', afternoon: '', night: '21:00' };
  }
  if (foodInstruction === 'Empty Stomach') {
    return { morning: '06:30', afternoon: '', night: '' };
  }
  if (foodInstruction === 'Before Food') {
    return { morning: '07:30', afternoon: '', night: '' };
  }
  return { morning: '09:00', afternoon: '', night: '' };
}

async function tryGeminiVisionAnalysis(filePath, mimeType, mode) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || mimeType === 'application/pdf') return null;

  try {
    const imgBase64 = fs.readFileSync(filePath).toString('base64');
    const prompt =
      mode === 'medicine_scan'
        ? `Analyze this image strictly. Determine if it is an authentic medicine packaging (tablet strip, blister pack, bottle, or medicine box). Return ONLY valid JSON:
{"isValid": boolean, "rejectionReason": string|null, "medicineName": string, "brand": string, "strength": string, "dosage": string, "frequency": "Once Daily"|"Twice Daily"|"Thrice Daily", "foodInstruction": "Before Food"|"After Food"|"With Food"|"Empty Stomach", "morningTiming": "HH:MM"|"", "afternoonTiming": "HH:MM"|"", "nightTiming": "HH:MM"|"", "durationDays": number, "uses": string, "foodInfo": string, "commonSideEffects": string, "importantPrecautions": string, "rawText": string}`
        : `Analyze this image strictly. Determine if it is an authentic medical prescription from a doctor/clinic. Selfies, scenery, food, random objects, or blank images must have isValid=false. Return ONLY valid JSON:
{"isValid": boolean, "rejectionReason": string|null, "doctorName": string|null, "rawText": string, "medicines": [{"medicine_name": string, "brand": string, "strength": string, "dosage": string, "frequency": string, "food_instruction": "Before Food"|"After Food"|"With Food"|"Empty Stomach"|"Anytime", "morning_timing": "HH:MM"|"", "afternoon_timing": "HH:MM"|"", "night_timing": "HH:MM"|"", "duration_days": number|null, "doctor_instructions": string, "uncertain_fields": string[]}]}`;

    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: imgBase64 } }
              ]
            }
          ],
          generationConfig: { responseMimeType: 'application/json' }
        })
      }
    );
    if (!resp.ok) return null;
    const json = await resp.json();
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return null;
    return JSON.parse(text);
  } catch (err) {
    console.warn('[Vision API fallback to Tesseract]', err.message);
    return null;
  }
}

async function extractTextFromImage(filePath, mimeType) {
  if (mimeType === 'application/pdf') {
    return {
      text: '',
      confidence: 0,
      notice: 'PDF stored securely. Automatic image OCR runs on JPG/PNG/WEBP images; please review extracted fields.'
    };
  }

  try {
    const result = await Tesseract.recognize(filePath, 'eng', {
      logger: () => {}
    });
    return {
      text: (result?.data?.text || '').trim(),
      confidence: Math.round(result?.data?.confidence || 0),
      notice: null
    };
  } catch (err) {
    console.error('[OCR Error]', err.message);
    return {
      text: '',
      confidence: 0,
      notice: 'OCR engine could not read this image clearly.'
    };
  }
}

async function getAllKnownCatalog() {
  const dbCatalog = await query('SELECT * FROM medicine_information');
  return { dbCatalog };
}

function findCatalogOrCommonMatch(text, dbCatalog) {
  const lower = String(text || '').toLowerCase();
  let dbItem = null;
  let commonItem = null;
  let matchedToken = '';

  for (const item of dbCatalog) {
    const names = [
      item.medicine_name,
      item.generic_name,
      ...(item.brand_examples ? item.brand_examples.split(',').map((s) => s.trim()) : [])
    ].filter(Boolean);
    for (const n of names) {
      if (n.length >= 3 && lower.includes(n.toLowerCase())) {
        dbItem = item;
        matchedToken = n;
        break;
      }
    }
    if (dbItem) break;
  }

  for (const c of COMMON_CLINICAL_MEDICINES) {
    const tokens = [c.name, c.generic, ...c.brands];
    for (const tok of tokens) {
      if (tok.length >= 3 && lower.includes(tok.toLowerCase())) {
        commonItem = c;
        if (!matchedToken) matchedToken = tok;
        break;
      }
    }
    if (commonItem) break;
  }

  if (!dbItem && !commonItem) return null;
  return { dbItem, commonItem, matchedToken };
}

function detectManufacturerBrand(rawText) {
  const lower = String(rawText || '').toLowerCase();
  for (const mfg of KNOWN_MANUFACTURERS) {
    if (lower.includes(mfg.toLowerCase())) return mfg;
  }
  return '';
}

function extractMedicineNameFromLine(line) {
  const cleaned = line
    .replace(/^\d+[\).\s-]+/, '')
    .replace(/\b(tab\.?|tablet|tablets|cap\.?|capsule|capsules|syp\.?|syrup|inj\.?)\b/gi, '')
    .split(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|units?)\b/i)[0]
    .replace(/[-:]+$/, '')
    .trim();
  if (!cleaned || cleaned.length < 3 || cleaned.length > 60) return '';
  return cleaned;
}

function enrichEntryWithDefaults({
  medicineName,
  brand,
  strength,
  dosage,
  frequency,
  foodInstruction,
  morningTiming,
  afternoonTiming,
  nightTiming,
  durationDays,
  doctorInstructions,
  matchInfo,
  rawText = ''
}) {
  const today = formatDateYYYYMMDD();
  const common = matchInfo?.commonItem || null;
  const db = matchInfo?.dbItem || null;
  const uncertainFields = [];

  const finalMedName = medicineName || db?.medicine_name || common?.name || '';
  if (!finalMedName) uncertainFields.push('medicine_name');

  let finalBrand = brand || '';
  if (!finalBrand) {
    const mfg = detectManufacturerBrand(rawText);
    const catalogBrand = db?.brand_examples?.split(',')[0]?.trim() || common?.brands?.[0] || '';
    finalBrand = catalogBrand && mfg ? `${catalogBrand} (${mfg})` : catalogBrand || mfg || 'Standard Generic';
    uncertainFields.push('brand');
  }

  const finalStrength = strength || common?.defaultStrength || db?.standard_strengths?.split(',')[0]?.trim() || '500 mg';
  if (!strength) uncertainFields.push('strength');

  const finalDosage = dosage || common?.defaultDosage || '1 Tablet';
  if (!dosage) uncertainFields.push('dosage');

  const finalFood = foodInstruction || common?.defaultFood || 'After Food';
  const finalFrequency = frequency || common?.defaultFrequency || 'Once Daily';
  if (!frequency) uncertainFields.push('frequency');

  const explicitTimings = { morning: morningTiming || '', afternoon: afternoonTiming || '', night: nightTiming || '' };
  let finalTimings = explicitTimings;
  if (!explicitTimings.morning && !explicitTimings.afternoon && !explicitTimings.night) {
    if (common && finalFrequency === common.defaultFrequency) {
      finalTimings = {
        morning: common.defaultMorning || '',
        afternoon: common.defaultAfternoon || '',
        night: common.defaultNight || ''
      };
    } else {
      finalTimings = applyDefaultTimingsFromFrequency(finalFrequency, finalFood);
    }
    uncertainFields.push('timings');
  }

  const isAntibiotic =
    Boolean(common?.isAntibiotic) ||
    /\b(azithromycin|amoxicillin|augmentin|cefixime|ciprofloxacin|doxycycline|ofloxacin|antibiotic)\b/i.test(
      `${finalMedName} ${rawText}`
    );
  const finalDuration = durationDays || common?.defaultDuration || (isAntibiotic ? 5 : 30);
  if (!durationDays) uncertainFields.push('duration_days');

  const finalInstructions =
    doctorInstructions ||
    `Take ${finalDosage.toLowerCase()} ${finalFood.toLowerCase()} as prescribed.`;

  return {
    medicine_info_id: db?.id || null,
    medicine_name: finalMedName,
    brand: finalBrand,
    strength: finalStrength,
    dosage: finalDosage,
    frequency: finalFrequency,
    morning_timing: finalTimings.morning,
    afternoon_timing: finalTimings.afternoon,
    night_timing: finalTimings.night,
    food_instruction: finalFood,
    duration_days: finalDuration,
    start_date: today,
    end_date: addDays(today, finalDuration),
    doctor_instructions: finalInstructions,
    uncertain_fields: [...new Set(uncertainFields)],
    needs_manual_verification: true
  };
}

async function validateAndParsePrescription(filePath, mimeType) {
  const vision = await tryGeminiVisionAnalysis(filePath, mimeType, 'prescription_scan');
  if (vision) {
    if (!vision.isValid) {
      return {
        isValid: false,
        error: "Invalid Image: Please upload a clear photo of a doctor's prescription",
        ocrRawText: vision.rawText || '',
        ocrConfidence: 0
      };
    }
    const { dbCatalog } = await getAllKnownCatalog();
    const meds = (vision.medicines || []).map((m) => {
      const matchInfo = findCatalogOrCommonMatch(m.medicine_name || '', dbCatalog);
      return enrichEntryWithDefaults({
        medicineName: m.medicine_name,
        brand: m.brand,
        strength: m.strength,
        dosage: m.dosage,
        frequency: m.frequency,
        foodInstruction: m.food_instruction,
        morningTiming: m.morning_timing,
        afternoonTiming: m.afternoon_timing,
        nightTiming: m.night_timing,
        durationDays: m.duration_days ? Number(m.duration_days) : null,
        doctorInstructions: m.doctor_instructions,
        matchInfo,
        rawText: vision.rawText || ''
      });
    });
    return {
      isValid: true,
      doctorName: vision.doctorName || null,
      ocrRawText: vision.rawText || '',
      ocrConfidence: 92,
      ocrNotice: null,
      extractedMedicines: meds
    };
  }

  const ocr = await extractTextFromImage(filePath, mimeType);
  if (mimeType === 'application/pdf') {
    return {
      isValid: true,
      doctorName: null,
      ocrRawText: ocr.text,
      ocrConfidence: ocr.confidence,
      ocrNotice: ocr.notice,
      extractedMedicines: await parsePrescriptionText('')
    };
  }

  const rawText = ocr.text || '';
  const alphaLen = rawText.replace(/[^a-zA-Z0-9]/g, '').length;
  const { dbCatalog } = await getAllKnownCatalog();

  const hasHeader = CLINICAL_HEADER_RE.test(rawText);
  const hasMedForm = MED_FORM_RE.test(rawText);
  const hasRegimen = REGIMEN_RE.test(rawText);
  const hasStrength = KNOWN_STRENGTH_RE.test(rawText);
  const hasCatalogMatch = rawText
    .split(/\r?\n/)
    .some((line) => Boolean(findCatalogOrCommonMatch(line, dbCatalog)));

  const signalCount = [hasHeader, hasMedForm, hasRegimen, hasStrength, hasCatalogMatch].filter(Boolean).length;
  const isPrescription = alphaLen >= 14 && (signalCount >= 2 || (hasCatalogMatch && (hasStrength || hasRegimen || hasHeader)));

  if (!isPrescription) {
    return {
      isValid: false,
      error: "Invalid Image: Please upload a clear photo of a doctor's prescription",
      ocrRawText: rawText,
      ocrConfidence: ocr.confidence
    };
  }

  const extractedMedicines = await parsePrescriptionText(rawText);
  const doctorMatch = rawText.match(/(?:^|\n)\s*(Dr\.?\s+[A-Za-z][A-Za-z.\s]{2,40})/i);

  return {
    isValid: true,
    doctorName: doctorMatch ? doctorMatch[1].trim() : null,
    ocrRawText: rawText,
    ocrConfidence: ocr.confidence,
    ocrNotice: ocr.confidence < 60 ? 'Some OCR text had low clarity. Highlighted fields should be verified carefully.' : ocr.notice,
    extractedMedicines
  };
}

async function parsePrescriptionText(rawText) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const { dbCatalog } = await getAllKnownCatalog();
  const candidates = [];

  for (const line of lines) {
    const strengthMatch = line.match(KNOWN_STRENGTH_RE);
    const dosageMatch = line.match(DOSAGE_RE);
    const durationMatch = line.match(DURATION_RE);
    const weeksMatch = line.match(WEEKS_RE);
    const monthsMatch = line.match(MONTHS_RE);
    const matchInfo = findCatalogOrCommonMatch(line, dbCatalog);
    const hasMedPrefix = /\b(tab\.?|tablet|cap\.?|capsule|syp\.?|syrup|inj\.?)\b/i.test(line);

    if (matchInfo || strengthMatch || dosageMatch || (hasMedPrefix && REGIMEN_RE.test(line))) {
      let foodInstruction = '';
      if (/empty\s*stomach/i.test(line)) foodInstruction = 'Empty Stomach';
      else if (/before\s*food|\bac\b/i.test(line)) foodInstruction = 'Before Food';
      else if (/with\s*food|with\s*meal/i.test(line)) foodInstruction = 'With Food';
      else if (/after\s*food|\bpc\b/i.test(line)) foodInstruction = 'After Food';

      let morningTiming = '';
      let afternoonTiming = '';
      let nightTiming = '';
      let frequency = '';

      if (/\b1-0-1\b|twice\s*daily|\bbd\b/i.test(line)) {
        frequency = 'Twice Daily';
        morningTiming = '09:00';
        nightTiming = '21:00';
      } else if (/\b1-1-1\b|thrice\s*daily|\btds\b/i.test(line)) {
        frequency = 'Thrice Daily';
        morningTiming = '09:00';
        afternoonTiming = '14:00';
        nightTiming = '21:00';
      } else if (/\b1-0-0\b|\bmorning\b|\bod\b|once\s*daily/i.test(line)) {
        frequency = 'Once Daily';
        morningTiming = foodInstruction === 'Empty Stomach' ? '06:30' : foodInstruction === 'Before Food' ? '07:30' : '09:00';
      } else if (/\b0-1-0\b|\bafternoon\b/i.test(line)) {
        frequency = 'Once Daily';
        afternoonTiming = '14:00';
      } else if (/\b0-0-1\b|\bnight\b|bedtime|\bhs\b/i.test(line)) {
        frequency = 'Once Daily';
        nightTiming = '21:00';
      } else {
        const explicitTimes = [...line.matchAll(TIME_RE)].map((m) => `${m[1].padStart(2, '0')}:${m[2]}`);
        if (explicitTimes.length) {
          morningTiming = explicitTimes[0] || '';
          afternoonTiming = explicitTimes[1] || '';
          nightTiming = explicitTimes[2] || '';
          frequency = explicitTimes.length === 2 ? 'Twice Daily' : explicitTimes.length >= 3 ? 'Thrice Daily' : 'Once Daily';
        }
      }

      let durationDays = null;
      if (durationMatch) durationDays = Number(durationMatch[1]);
      else if (weeksMatch) durationDays = Number(weeksMatch[1]) * 7;
      else if (monthsMatch) durationDays = Number(monthsMatch[1]) * 30;

      let medicineName = '';
      let brand = '';

      if (matchInfo?.dbItem) {
        medicineName = matchInfo.dbItem.medicine_name;
        if (matchInfo.matchedToken.toLowerCase() !== medicineName.toLowerCase()) {
          brand = matchInfo.matchedToken;
        }
      } else if (matchInfo?.commonItem) {
        medicineName = matchInfo.commonItem.name;
        if (matchInfo.matchedToken.toLowerCase() !== medicineName.toLowerCase()) {
          brand = matchInfo.matchedToken;
        }
      } else {
        medicineName = extractMedicineNameFromLine(line);
      }

      candidates.push(
        enrichEntryWithDefaults({
          medicineName,
          brand,
          strength: strengthMatch ? strengthMatch[1] : '',
          dosage: dosageMatch ? dosageMatch[1] : '',
          frequency,
          foodInstruction,
          morningTiming,
          afternoonTiming,
          nightTiming,
          durationDays,
          doctorInstructions: line,
          matchInfo,
          rawText: line
        })
      );
    }
  }

  if (!candidates.length) {
    candidates.push(
      enrichEntryWithDefaults({
        medicineName: '',
        brand: '',
        strength: '',
        dosage: '',
        frequency: 'Once Daily',
        foodInstruction: 'After Food',
        morningTiming: '09:00',
        afternoonTiming: '',
        nightTiming: '',
        durationDays: 5,
        doctorInstructions: rawText ? lines.slice(0, 3).join(' | ') : '',
        matchInfo: null,
        rawText
      })
    );
  }

  return candidates;
}

async function validateAndAnalyzeMedicinePackaging(filePath, mimeType) {
  const { dbCatalog } = await getAllKnownCatalog();
  const vision = await tryGeminiVisionAnalysis(filePath, mimeType, 'medicine_scan');
  if (vision) {
    if (!vision.isValid) {
      return {
        isValid: false,
        error: 'Invalid Image: Please upload a clear photo of a medicine strip, bottle, or packaging'
      };
    }
    const matchInfo = findCatalogOrCommonMatch(`${vision.medicineName} ${vision.brand}`, dbCatalog);
    const enriched = enrichEntryWithDefaults({
      medicineName: vision.medicineName,
      brand: vision.brand,
      strength: vision.strength,
      dosage: vision.dosage,
      frequency: vision.frequency,
      foodInstruction: vision.foodInstruction,
      morningTiming: vision.morningTiming,
      afternoonTiming: vision.afternoonTiming,
      nightTiming: vision.nightTiming,
      durationDays: vision.durationDays,
      doctorInstructions: vision.foodInfo,
      matchInfo,
      rawText: vision.rawText || ''
    });

    return {
      isValid: true,
      ocrRawText: vision.rawText || '',
      ocrConfidence: 92,
      medicineInfoId: enriched.medicine_info_id,
      extracted: {
        medicineName: enriched.medicine_name,
        brand: enriched.brand,
        strength: enriched.strength,
        dosage: enriched.dosage,
        frequency: enriched.frequency,
        foodInstruction: enriched.food_instruction,
        morningTiming: enriched.morning_timing,
        afternoonTiming: enriched.afternoon_timing,
        nightTiming: enriched.night_timing,
        durationDays: enriched.duration_days,
        startDate: enriched.start_date,
        endDate: enriched.end_date,
        doctorInstructions: enriched.doctor_instructions,
        uncertainFields: enriched.uncertain_fields,
        uses: vision.uses || 'Verify therapeutic uses on printed leaflet.',
        foodInfo: vision.foodInfo || 'Consult label or doctor regarding meal timing.',
        commonSideEffects: vision.commonSideEffects || 'Check package insert for potential side effects.',
        importantPrecautions: vision.importantPrecautions || 'Confirm exact strength and expiry date before taking.'
      }
    };
  }

  const ocr = await extractTextFromImage(filePath, mimeType);
  const rawText = ocr.text || '';
  const alphaLen = rawText.replace(/[^a-zA-Z0-9]/g, '').length;

  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let matched = findCatalogOrCommonMatch(rawText, dbCatalog);

  const hasPackageCues = PACKAGE_RE.test(rawText) || MED_FORM_RE.test(rawText);
  const hasStrength = KNOWN_STRENGTH_RE.test(rawText);
  const isValidMedicinePkg = alphaLen >= 8 && (Boolean(matched) || (hasPackageCues && hasStrength) || (hasPackageCues && alphaLen >= 18));

  if (!isValidMedicinePkg) {
    return {
      isValid: false,
      error: 'Invalid Image: Please upload a clear photo of a medicine strip, bottle, or packaging'
    };
  }

  const strengthMatch = rawText.match(KNOWN_STRENGTH_RE);
  const dosageMatch = rawText.match(DOSAGE_RE);
  const dbItem = matched?.dbItem || null;
  const commonItem = matched?.commonItem || null;

  const detectedName =
    dbItem?.medicine_name ||
    commonItem?.name ||
    extractMedicineNameFromLine(lines.find((l) => KNOWN_STRENGTH_RE.test(l) || MED_FORM_RE.test(l)) || lines[0] || '');

  let detectedBrand = '';
  if (matched && matched.matchedToken.toLowerCase() !== detectedName.toLowerCase()) {
    detectedBrand = matched.matchedToken;
  }

  const enriched = enrichEntryWithDefaults({
    medicineName: detectedName,
    brand: detectedBrand,
    strength: strengthMatch ? strengthMatch[1] : '',
    dosage: dosageMatch ? dosageMatch[1] : '',
    frequency: '',
    foodInstruction: '',
    morningTiming: '',
    afternoonTiming: '',
    nightTiming: '',
    durationDays: null,
    doctorInstructions: commonItem?.defaultFoodInfo || dbItem?.food_interactions || '',
    matchInfo: matched,
    rawText
  });

  return {
    isValid: true,
    ocrRawText: rawText,
    ocrConfidence: ocr.confidence,
    medicineInfoId: dbItem?.id || null,
    extracted: {
      medicineName: enriched.medicine_name,
      brand: enriched.brand,
      strength: enriched.strength,
      dosage: enriched.dosage,
      frequency: enriched.frequency,
      foodInstruction: enriched.food_instruction,
      morningTiming: enriched.morning_timing,
      afternoonTiming: enriched.afternoon_timing,
      nightTiming: enriched.night_timing,
      durationDays: enriched.duration_days,
      startDate: enriched.start_date,
      endDate: enriched.end_date,
      doctorInstructions: enriched.doctor_instructions,
      uncertainFields: enriched.uncertain_fields,
      uses: dbItem?.general_uses || commonItem?.defaultUses || 'Verify therapeutic uses on the printed medicine leaflet.',
      foodInfo: dbItem?.food_interactions || commonItem?.defaultFoodInfo || 'Confirm before/after food timing with your prescription.',
      commonSideEffects: dbItem?.common_side_effects || commonItem?.defaultSideEffects || 'Refer to the package insert or consult your pharmacist for side effects.',
      importantPrecautions: dbItem?.important_precautions || commonItem?.defaultPrecautions || 'Verify dosage, expiry date, and doctor instructions before taking.'
    },
    possibleMatches: dbItem
      ? [
          {
            medicine_info_id: dbItem.id,
            medicine_name: dbItem.medicine_name,
            generic_name: dbItem.generic_name,
            brand_examples: dbItem.brand_examples,
            standard_strengths: dbItem.standard_strengths,
            verification_status: 'Possible Match – Manual Verification Required'
          }
        ]
      : [],
    safetyNotice:
      'Important: Always verify the printed medicine name, strength, and expiry date on the physical package before saving directly to your schedule.'
  };
}

module.exports = {
  extractTextFromImage,
  parsePrescriptionText,
  validateAndParsePrescription,
  validateAndAnalyzeMedicinePackaging
};
