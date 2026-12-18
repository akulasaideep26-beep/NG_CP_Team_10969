const { query } = require('../config/database');

const EDUCATIONAL_DISCLAIMER =
  'General educational reference only. This information does not replace personalized medical advice from your prescribing doctor or pharmacist, and never alters your prescribed dosage.';

async function listMedicineInformation(patientId, searchQuery = '') {
  const params = [patientId];
  let where = '';
  if (searchQuery) {
    where = ' AND (mi.medicine_name LIKE ? OR mi.generic_name LIKE ? OR mi.brand_examples LIKE ? OR mi.medicine_category LIKE ?)';
    const like = `%${searchQuery}%`;
    params.push(like, like, like, like);
  }

  // Return saved patient medicines linked with verified info, plus verified catalog items
  const savedRows = await query(
    `SELECT DISTINCT ms.id AS schedule_id, ms.medicine_name AS saved_medicine_name, ms.brand AS saved_brand,
            ms.strength AS saved_strength, ms.dosage AS saved_dosage, ms.food_instruction,
            COALESCE(ms.image_url, mi.image_url) AS image_url,
            mi.id AS medicine_info_id, mi.generic_name, mi.brand_examples, mi.standard_strengths,
            mi.medicine_category, mi.general_uses, mi.common_side_effects, mi.important_precautions,
            mi.food_interactions, mi.storage_instructions, mi.trusted_source, mi.source_url, mi.is_verified
     FROM medication_schedules ms
     LEFT JOIN medicine_information mi
       ON mi.id = ms.medicine_info_id
       OR LOWER(mi.medicine_name) = LOWER(ms.medicine_name)
       OR LOWER(mi.generic_name) = LOWER(ms.medicine_name)
     WHERE ms.patient_id = ? AND ms.is_active = 1`,
    [patientId]
  );

  const catalogRows = await query(
    `SELECT id AS medicine_info_id, medicine_name, generic_name, brand_examples, standard_strengths,
            medicine_category, general_uses, common_side_effects, important_precautions,
            food_interactions, storage_instructions, trusted_source, source_url, image_url, is_verified
     FROM medicine_information mi
     WHERE 1=1 ${where.replace('mi.', '')}
     ORDER BY medicine_name ASC`,
    searchQuery ? params.slice(1) : []
  );

  const savedMedicines = savedRows.map((row) => ({
    scheduleId: row.schedule_id,
    medicineInfoId: row.medicine_info_id,
    medicineName: row.saved_medicine_name,
    brand: row.saved_brand || row.brand_examples || 'Not specified',
    strength: row.saved_strength || row.standard_strengths || 'Not specified',
    imageUrl: row.image_url || null,
    available: Boolean(row.medicine_info_id && row.is_verified),
    unavailableMessage: row.medicine_info_id ? null : 'Medicine information is currently unavailable.',
    medicineCategory: row.medicine_category || null,
    generalUses: row.general_uses || null,
    commonSideEffects: row.common_side_effects || null,
    importantPrecautions: row.important_precautions || null,
    foodInteractions: row.food_interactions || null,
    storageInstructions: row.storage_instructions || null,
    trustedSource: row.trusted_source || null,
    sourceUrl: row.source_url || null
  }));

  return {
    savedMedicines,
    verifiedCatalog: catalogRows,
    disclaimer: EDUCATIONAL_DISCLAIMER
  };
}

async function getMedicineInformationByIdOrName(identifier, patientId) {
  const numId = Number(identifier);
  let row = null;

  if (Number.isInteger(numId) && numId > 0) {
    const byId = await query('SELECT * FROM medicine_information WHERE id = ? LIMIT 1', [numId]);
    if (byId.length) row = byId[0];
  }

  if (!row && identifier) {
    const clean = String(identifier).trim();
    const byName = await query(
      `SELECT * FROM medicine_information
       WHERE LOWER(medicine_name) = LOWER(?)
          OR LOWER(generic_name) = LOWER(?)
          OR LOWER(brand_examples) LIKE LOWER(?)
       LIMIT 1`,
      [clean, clean, `%${clean}%`]
    );
    if (byName.length) row = byName[0];
  }

  // Also check if this corresponds to a saved schedule for context (read-only)
  let patientSchedule = null;
  if (patientId) {
    const scheds = await query(
      `SELECT id, medicine_name, brand, strength, dosage, food_instruction, image_url
       FROM medication_schedules
       WHERE patient_id = ? AND is_active = 1 AND (medicine_info_id = ? OR LOWER(medicine_name) = LOWER(?))
       ORDER BY image_url IS NULL, id DESC
       LIMIT 1`,
      [patientId, row ? row.id : -1, String(identifier || '')]
    );
    if (scheds.length) patientSchedule = scheds[0];
  }

  if (!row) {
    return {
      available: false,
      message: 'Medicine information is currently unavailable.',
      medicineName: patientSchedule?.medicine_name || String(identifier || 'Unknown Medicine'),
      brand: patientSchedule?.brand || 'Not specified',
      strength: patientSchedule?.strength || 'Not specified',
      imageUrl: patientSchedule?.image_url || null,
      disclaimer: EDUCATIONAL_DISCLAIMER
    };
  }

  return {
    available: true,
    id: row.id,
    medicineName: patientSchedule?.medicine_name || row.medicine_name,
    genericName: row.generic_name,
    brand: patientSchedule?.brand || row.brand_examples || 'Not specified',
    strength: patientSchedule?.strength || row.standard_strengths || 'Not specified',
    imageUrl: patientSchedule?.image_url || row.image_url || null,
    medicineCategory: row.medicine_category,
    generalUses: row.general_uses,
    commonSideEffects: row.common_side_effects,
    importantPrecautions: row.important_precautions,
    foodInteractions: row.food_interactions,
    storageInstructions: row.storage_instructions,
    trustedSource: row.trusted_source,
    sourceUrl: row.source_url,
    disclaimer: EDUCATIONAL_DISCLAIMER
  };
}

module.exports = {
  EDUCATIONAL_DISCLAIMER,
  listMedicineInformation,
  getMedicineInformationByIdOrName
};
