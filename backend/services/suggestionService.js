const { query } = require('../config/database');

function getFoodImageUrl(name = '') {
  const n = String(name).toLowerCase();
  if (n.includes('curd') || n.includes('buttermilk') || n.includes('chaas')) return '/assets/images/food-curd-buttermilk.jpg';
  if (n.includes('moong') || n.includes('roti') || n.includes('phulka')) return '/assets/images/food-moong-roti.jpg';
  if (n.includes('ragi') || n.includes('oats') || n.includes('khichdi')) return '/assets/images/food-ragi-oats.jpg';
  if (n.includes('chana') || n.includes('lauki') || n.includes('gourd')) return '/assets/images/food-chana-lauki.jpg';
  return '/assets/images/widget-nutrition.jpg';
}

function getExerciseImageUrl(name = '') {
  const n = String(name).toLowerCase();
  if (n.includes('ankle') || n.includes('seated ankle')) return '/assets/images/exercise-seated-ankle.jpg';
  if (n.includes('neck') || n.includes('shoulder') || n.includes('stretch')) return '/assets/images/exercise-neck-shoulder.jpg';
  if (n.includes('breath') || n.includes('diaphragm')) return '/assets/images/exercise-breathing.jpg';
  if (n.includes('walk') || n.includes('stroll')) return '/assets/images/exercise-walking.jpg';
  return '/assets/images/exercise-gentle-wellness.jpg';
}

const DEMO_PROFILES = {
  diabetes_bp: {
    profileKey: 'diabetes_bp',
    label: 'Diabetes & BP Example (Demonstration Only)',
    isDemo: true,
    conditions: ['Type 2 Diabetes', 'Mild Hypertension'],
    medicines: ['Metformin 500 mg', 'Amlodipine 5 mg'],
    allergies: ['None'],
    mobility: 'Moderate indoor walking tolerated',
    preferences: 'Vegetarian, low-sodium'
  },
  thyroid_gastric: {
    profileKey: 'thyroid_gastric',
    label: 'Thyroid & Gastric Example (Demonstration Only)',
    isDemo: true,
    conditions: ['Hypothyroidism', 'Acid Reflux / Gastric Sensitivity'],
    medicines: ['Levothyroxine 50 mcg', 'Pantoprazole 40 mg'],
    allergies: ['None'],
    mobility: 'Low mobility, mild joint stiffness',
    preferences: 'Soft, mild, non-spicy meals'
  },
  heart_cholesterol: {
    profileKey: 'heart_cholesterol',
    label: 'Heart & Cholesterol Example (Demonstration Only)',
    isDemo: true,
    conditions: ['Dyslipidemia', 'Cardiovascular Risk Support'],
    medicines: ['Atorvastatin 10 mg'],
    allergies: ['None'],
    mobility: 'Seated exercises preferred outdoors with cane',
    preferences: 'Heart-friendly low saturated fat'
  }
};

function mapConditionTokens(conditionsText = '', medicinesList = []) {
  const text = `${conditionsText} ${medicinesList.join(' ')}`.toLowerCase();
  const tags = new Set(['general']);
  if (/diabet|metformin|sugar|glucose/i.test(text)) tags.add('diabetes');
  if (/hypertension|blood pressure|\bbp\b|amlodipine/i.test(text)) tags.add('hypertension');
  if (/thyroid|levothyroxine/i.test(text)) tags.add('thyroid');
  if (/gastric|reflux|acidity|pantoprazole|gerd/i.test(text)) tags.add('gastric');
  if (/cholesterol|dyslipidemia|heart|atorvastatin|statin/i.test(text)) tags.add('cholesterol');
  return [...tags];
}

function mapMedicineInteractionTags(medicinesList = []) {
  const text = medicinesList.join(' ').toLowerCase();
  const tags = [];
  if (text.includes('metformin')) tags.push('metformin');
  if (text.includes('levothyroxine')) tags.push('levothyroxine');
  if (text.includes('atorvastatin') || text.includes('statin')) tags.push('statin');
  if (text.includes('amlodipine')) tags.push('antihypertensive');
  if (text.includes('pantoprazole')) tags.push('ppi');
  return tags;
}

function getMobilityLevel(mobilityText = '') {
  const lower = String(mobilityText).toLowerCase();
  if (/seated\s*only|wheelchair|bedbound|cane|severe/i.test(lower)) return 'seated_only';
  if (/stiff|low\s*mobility|knee|joint|gentle/i.test(lower)) return 'low_mobility';
  return 'moderate_mobility';
}

async function resolveProfileContext(patientProfile, profileKey = 'active') {
  if (profileKey !== 'active' && DEMO_PROFILES[profileKey]) {
    const demo = DEMO_PROFILES[profileKey];
    return {
      ...demo,
      conditionTags: mapConditionTokens(demo.conditions.join(' '), demo.medicines),
      medicineTags: mapMedicineInteractionTags(demo.medicines),
      allergyTokens: [],
      mobilityLevel: getMobilityLevel(demo.mobility)
    };
  }

  const meds = await query(
    `SELECT medicine_name, strength, food_instruction FROM medication_schedules
     WHERE patient_id = ? AND is_active = 1`,
    [patientProfile.id]
  );

  const medNames = meds.map((m) => [m.medicine_name, m.strength].filter(Boolean).join(' '));
  const allergyTokens = String(patientProfile.allergies || '')
    .toLowerCase()
    .split(/[,;/]+/)
    .map((s) => s.trim())
    .filter((s) => s && s !== 'none' && s !== 'none reported');

  return {
    profileKey: 'active',
    label: `${patientProfile.full_name} – Active Verified Profile`,
    isDemo: false,
    conditions: patientProfile.known_health_conditions ? patientProfile.known_health_conditions.split(',').map((s) => s.trim()) : [],
    medicines: medNames,
    allergies: allergyTokens.length ? allergyTokens : ['None reported'],
    mobility: patientProfile.mobility_limitations || 'No specific mobility limits recorded',
    preferences: patientProfile.dietary_preferences || 'Standard home diet',
    conditionTags: mapConditionTokens(patientProfile.known_health_conditions || '', medNames),
    medicineTags: mapMedicineInteractionTags(medNames),
    allergyTokens,
    mobilityLevel: getMobilityLevel(patientProfile.mobility_limitations || '')
  };
}

async function getFoodSuggestions(patientProfile, profileKey = 'active') {
  const ctx = await resolveProfileContext(patientProfile, profileKey);
  const allFoods = await query('SELECT * FROM food_suggestions ORDER BY id ASC');

  const suggestions = allFoods
    .filter((item) => {
      // Filter out items matching recorded allergies
      const contra = String(item.contraindicated_allergens || '')
        .toLowerCase()
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const hasAllergyConflict = ctx.allergyTokens.some((al) =>
        contra.some((c) => al.includes(c) || c.includes(al))
      );
      if (hasAllergyConflict) return false;

      const suitable = String(item.suitable_conditions || '').split(',').map((s) => s.trim());
      return ctx.conditionTags.some((tag) => suitable.includes(tag));
    })
    .map((item) => {
      const interactionTags = String(item.medicine_interaction_tags || '').split(',').map((s) => s.trim());
      const relevantMedMatches = ctx.medicineTags.filter((t) => interactionTags.includes(t));
      const clinicianReviewFlag =
        ctx.conditions.length === 0 || (relevantMedMatches.includes('levothyroxine') && /curd|ragi/i.test(item.food_name))
          ? 'Clinician review advised for timing alongside thyroid or specialized regimens.'
          : null;

      return {
        id: item.id,
        foodName: item.food_name,
        imageUrl: getFoodImageUrl(item.food_name),
        whySuggested: item.why_suggested,
        generalBenefits: item.general_benefits,
        relevantPrecautions: item.relevant_precautions,
        clinicianReviewNote: clinicianReviewFlag || item.requires_clinician_review_for,
        trustedSource: item.trusted_source
      };
    });

  return {
    context: ctx,
    suggestions,
    safetyNotice:
      'Food Suggestions are general educational options from curated nutrition references and do not replace individualized dietitian or physician care. Medication schedules and food instructions remain unchanged.'
  };
}

async function getExerciseSuggestions(patientProfile, profileKey = 'active') {
  const ctx = await resolveProfileContext(patientProfile, profileKey);
  const allExercises = await query('SELECT * FROM exercise_suggestions ORDER BY id ASC');

  const suggestions = allExercises
    .filter((item) => {
      if (ctx.mobilityLevel === 'seated_only' && item.mobility_compatibility === 'moderate_mobility') {
        return false;
      }
      const suitable = String(item.suitable_conditions || '').split(',').map((s) => s.trim());
      return ctx.conditionTags.some((tag) => suitable.includes(tag));
    })
    .map((item) => ({
      id: item.id,
      exerciseName: item.exercise_name,
      imageUrl: getExerciseImageUrl(item.exercise_name),
      generalBenefits: item.general_benefits,
      simpleExplanation: item.simple_explanation,
      safetyPrecautions: item.safety_precautions,
      mobilityCompatibility: item.mobility_compatibility,
      clinicianReviewNote: item.requires_clinician_review_for,
      trustedSource: item.trusted_source
    }));

  return {
    context: ctx,
    suggestions,
    safetyNotice:
      'Exercise Suggestions focus on gentle, low-impact movement. Stop immediately if you experience dizziness, chest discomfort, or pain, and consult your doctor before starting new physical routines.'
  };
}

module.exports = {
  DEMO_PROFILES,
  getFoodSuggestions,
  getExerciseSuggestions
};
