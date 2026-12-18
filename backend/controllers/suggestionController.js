const { getFoodSuggestions, getExerciseSuggestions, DEMO_PROFILES } = require('../services/suggestionService');

async function fetchFoodSuggestions(req, res, next) {
  try {
    const profileKey = req.query.profile || 'active';
    const result = await getFoodSuggestions(req.patientProfile, profileKey);
    return res.json({
      availableProfiles: [
        { key: 'active', label: 'Active Patient Prescription' },
        ...Object.values(DEMO_PROFILES).map((p) => ({ key: p.profileKey, label: p.label }))
      ],
      ...result
    });
  } catch (err) {
    next(err);
  }
}

async function fetchExerciseSuggestions(req, res, next) {
  try {
    const profileKey = req.query.profile || 'active';
    const result = await getExerciseSuggestions(req.patientProfile, profileKey);
    return res.json({
      availableProfiles: [
        { key: 'active', label: 'Active Patient Prescription' },
        ...Object.values(DEMO_PROFILES).map((p) => ({ key: p.profileKey, label: p.label }))
      ],
      ...result
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  fetchFoodSuggestions,
  fetchExerciseSuggestions
};
