const { listMedicineInformation, getMedicineInformationByIdOrName } = require('../services/medicineInfoService');
const { sanitizeString } = require('../utils/validators');

async function getAllMedicineInfo(req, res, next) {
  try {
    const search = sanitizeString(req.query.q, 120) || '';
    const data = await listMedicineInformation(req.patientProfile.id, search);
    return res.json(data);
  } catch (err) {
    next(err);
  }
}

async function getSingleMedicineInfo(req, res, next) {
  try {
    const identifier = sanitizeString(req.params.id, 150);
    if (!identifier) {
      return res.status(400).json({ error: 'Medicine identifier is required.' });
    }
    const info = await getMedicineInformationByIdOrName(identifier, req.patientProfile.id);
    return res.json(info);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getAllMedicineInfo,
  getSingleMedicineInfo
};
