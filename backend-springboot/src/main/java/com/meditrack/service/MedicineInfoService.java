package com.meditrack.service;

import com.meditrack.util.JdbcRowHelper;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class MedicineInfoService {

    public static final String EDUCATIONAL_DISCLAIMER =
            "General educational reference only. This information does not replace personalized medical advice from your prescribing doctor or pharmacist, and never alters your prescribed dosage.";

    private final JdbcTemplate jdbc;

    public MedicineInfoService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Map<String, Object> listMedicineInformation(Integer patientId, String searchQuery) {
        List<Map<String, Object>> savedRows = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                """
                SELECT DISTINCT ms.id AS schedule_id, ms.medicine_name AS saved_medicine_name, ms.brand AS saved_brand,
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
                WHERE ms.patient_id = ? AND ms.is_active = 1
                """,
                patientId));

        List<Map<String, Object>> catalogRows;
        if (searchQuery != null && !searchQuery.isBlank()) {
            String like = "%" + searchQuery.trim() + "%";
            catalogRows = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                    """
                    SELECT id AS medicine_info_id, medicine_name, generic_name, brand_examples, standard_strengths,
                           medicine_category, general_uses, common_side_effects, important_precautions,
                           food_interactions, storage_instructions, trusted_source, source_url, image_url, is_verified
                    FROM medicine_information
                    WHERE medicine_name LIKE ? OR generic_name LIKE ? OR brand_examples LIKE ? OR medicine_category LIKE ?
                    ORDER BY medicine_name ASC
                    """,
                    like, like, like, like));
        } else {
            catalogRows = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                    """
                    SELECT id AS medicine_info_id, medicine_name, generic_name, brand_examples, standard_strengths,
                           medicine_category, general_uses, common_side_effects, important_precautions,
                           food_interactions, storage_instructions, trusted_source, source_url, image_url, is_verified
                    FROM medicine_information
                    ORDER BY medicine_name ASC
                    """));
        }

        List<Map<String, Object>> savedMedicines = new ArrayList<>();
        for (Map<String, Object> row : savedRows) {
            boolean hasInfo = row.get("medicine_info_id") != null && Boolean.TRUE.equals(row.get("is_verified"));
            String savedBrand = str(row.get("saved_brand"));
            String brandEx = str(row.get("brand_examples"));
            String savedStr = str(row.get("saved_strength"));
            String stdStr = str(row.get("standard_strengths"));

            Map<String, Object> item = new LinkedHashMap<>();
            item.put("scheduleId", row.get("schedule_id"));
            item.put("medicineInfoId", row.get("medicine_info_id"));
            item.put("medicineName", row.get("saved_medicine_name"));
            item.put("brand", savedBrand != null ? savedBrand : (brandEx != null ? brandEx : "Not specified"));
            item.put("strength", savedStr != null ? savedStr : (stdStr != null ? stdStr : "Not specified"));
            item.put("imageUrl", row.get("image_url"));
            item.put("available", hasInfo);
            item.put("unavailableMessage", row.get("medicine_info_id") != null ? null : "Medicine information is currently unavailable.");
            item.put("medicineCategory", row.get("medicine_category"));
            item.put("generalUses", row.get("general_uses"));
            item.put("commonSideEffects", row.get("common_side_effects"));
            item.put("importantPrecautions", row.get("important_precautions"));
            item.put("foodInteractions", row.get("food_interactions"));
            item.put("storageInstructions", row.get("storage_instructions"));
            item.put("trustedSource", row.get("trusted_source"));
            item.put("sourceUrl", row.get("source_url"));
            savedMedicines.add(item);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("savedMedicines", savedMedicines);
        out.put("verifiedCatalog", catalogRows);
        out.put("disclaimer", EDUCATIONAL_DISCLAIMER);
        return out;
    }

    public Map<String, Object> getMedicineInformationByIdOrName(String identifier, Integer patientId) {
        Map<String, Object> row = null;
        try {
            int numId = Integer.parseInt(identifier.trim());
            if (numId > 0) {
                var byId = JdbcRowHelper.normalizeRows(
                        jdbc.queryForList("SELECT * FROM medicine_information WHERE id = ? LIMIT 1", numId));
                if (!byId.isEmpty()) row = byId.get(0);
            }
        } catch (NumberFormatException ignored) {}

        if (row == null && identifier != null && !identifier.isBlank()) {
            String clean = identifier.trim();
            var byName = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                    """
                    SELECT * FROM medicine_information
                    WHERE LOWER(medicine_name) = LOWER(?)
                       OR LOWER(generic_name) = LOWER(?)
                       OR LOWER(brand_examples) LIKE LOWER(?)
                    LIMIT 1
                    """,
                    clean, clean, "%" + clean + "%"));
            if (!byName.isEmpty()) row = byName.get(0);
        }

        Map<String, Object> patientSchedule = null;
        if (patientId != null) {
            Integer rowId = row != null ? ((Number) row.get("id")).intValue() : -1;
            var scheds = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                    """
                    SELECT id, medicine_name, brand, strength, dosage, food_instruction, image_url
                    FROM medication_schedules
                    WHERE patient_id = ? AND is_active = 1 AND (medicine_info_id = ? OR LOWER(medicine_name) = LOWER(?))
                    ORDER BY image_url IS NULL, id DESC
                    LIMIT 1
                    """,
                    patientId, rowId, identifier != null ? identifier : ""));
            if (!scheds.isEmpty()) patientSchedule = scheds.get(0);
        }

        if (row == null) {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("available", false);
            out.put("message", "Medicine information is currently unavailable.");
            out.put("medicineName", patientSchedule != null ? patientSchedule.get("medicine_name") : identifier);
            out.put("brand", patientSchedule != null && patientSchedule.get("brand") != null ? patientSchedule.get("brand") : "Not specified");
            out.put("strength", patientSchedule != null && patientSchedule.get("strength") != null ? patientSchedule.get("strength") : "Not specified");
            out.put("imageUrl", patientSchedule != null ? patientSchedule.get("image_url") : null);
            out.put("disclaimer", EDUCATIONAL_DISCLAIMER);
            return out;
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("available", true);
        out.put("id", row.get("id"));
        out.put("medicineName", patientSchedule != null ? patientSchedule.get("medicine_name") : row.get("medicine_name"));
        out.put("genericName", row.get("generic_name"));
        out.put("brand", patientSchedule != null && str(patientSchedule.get("brand")) != null
                ? patientSchedule.get("brand")
                : (str(row.get("brand_examples")) != null ? row.get("brand_examples") : "Not specified"));
        out.put("strength", patientSchedule != null && str(patientSchedule.get("strength")) != null
                ? patientSchedule.get("strength")
                : (str(row.get("standard_strengths")) != null ? row.get("standard_strengths") : "Not specified"));
        out.put("imageUrl", patientSchedule != null && patientSchedule.get("image_url") != null
                ? patientSchedule.get("image_url")
                : row.get("image_url"));
        out.put("medicineCategory", row.get("medicine_category"));
        out.put("generalUses", row.get("general_uses"));
        out.put("commonSideEffects", row.get("common_side_effects"));
        out.put("importantPrecautions", row.get("important_precautions"));
        out.put("foodInteractions", row.get("food_interactions"));
        out.put("storageInstructions", row.get("storage_instructions"));
        out.put("trustedSource", row.get("trusted_source"));
        out.put("sourceUrl", row.get("source_url"));
        out.put("disclaimer", EDUCATIONAL_DISCLAIMER);
        return out;
    }

    private String str(Object o) {
        if (o == null) return null;
        String s = String.valueOf(o).trim();
        return s.isEmpty() ? null : s;
    }
}
