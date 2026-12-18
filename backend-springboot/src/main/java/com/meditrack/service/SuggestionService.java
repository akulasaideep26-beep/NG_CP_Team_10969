package com.meditrack.service;

import com.meditrack.entity.PatientProfile;
import com.meditrack.util.JdbcRowHelper;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class SuggestionService {

    private static final Pattern RE_DIABETES = Pattern.compile("diabet|metformin|sugar|glucose", Pattern.CASE_INSENSITIVE);
    private static final Pattern RE_HYPERTENSION = Pattern.compile("hypertension|blood pressure|\\bbp\\b|amlodipine", Pattern.CASE_INSENSITIVE);
    private static final Pattern RE_THYROID = Pattern.compile("thyroid|levothyroxine", Pattern.CASE_INSENSITIVE);
    private static final Pattern RE_GASTRIC = Pattern.compile("gastric|reflux|acidity|pantoprazole|gerd", Pattern.CASE_INSENSITIVE);
    private static final Pattern RE_CHOLESTEROL = Pattern.compile("cholesterol|dyslipidemia|heart|atorvastatin|statin", Pattern.CASE_INSENSITIVE);

    private static final Pattern RE_SEATED = Pattern.compile("seated\\s*only|wheelchair|bedbound|cane|severe", Pattern.CASE_INSENSITIVE);
    private static final Pattern RE_LOW_MOB = Pattern.compile("stiff|low\\s*mobility|knee|joint|gentle", Pattern.CASE_INSENSITIVE);
    private static final Pattern RE_CURD_RAGI = Pattern.compile("curd|ragi", Pattern.CASE_INSENSITIVE);

    private static final Map<String, Map<String, Object>> DEMO_PROFILES = createDemoProfiles();

    private final JdbcTemplate jdbc;

    public SuggestionService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private static Map<String, Map<String, Object>> createDemoProfiles() {
        Map<String, Map<String, Object>> map = new LinkedHashMap<>();

        Map<String, Object> d1 = new LinkedHashMap<>();
        d1.put("profileKey", "diabetes_bp");
        d1.put("label", "Diabetes & BP Example (Demonstration Only)");
        d1.put("isDemo", true);
        d1.put("conditions", List.of("Type 2 Diabetes", "Mild Hypertension"));
        d1.put("medicines", List.of("Metformin 500 mg", "Amlodipine 5 mg"));
        d1.put("allergies", List.of("None"));
        d1.put("mobility", "Moderate indoor walking tolerated");
        d1.put("preferences", "Vegetarian, low-sodium");
        map.put("diabetes_bp", d1);

        Map<String, Object> d2 = new LinkedHashMap<>();
        d2.put("profileKey", "thyroid_gastric");
        d2.put("label", "Thyroid & Gastric Example (Demonstration Only)");
        d2.put("isDemo", true);
        d2.put("conditions", List.of("Hypothyroidism", "Acid Reflux / Gastric Sensitivity"));
        d2.put("medicines", List.of("Levothyroxine 50 mcg", "Pantoprazole 40 mg"));
        d2.put("allergies", List.of("None"));
        d2.put("mobility", "Low mobility, mild joint stiffness");
        d2.put("preferences", "Soft, mild, non-spicy meals");
        map.put("thyroid_gastric", d2);

        Map<String, Object> d3 = new LinkedHashMap<>();
        d3.put("profileKey", "heart_cholesterol");
        d3.put("label", "Heart & Cholesterol Example (Demonstration Only)");
        d3.put("isDemo", true);
        d3.put("conditions", List.of("Dyslipidemia", "Cardiovascular Risk Support"));
        d3.put("medicines", List.of("Atorvastatin 10 mg"));
        d3.put("allergies", List.of("None"));
        d3.put("mobility", "Seated exercises preferred outdoors with cane");
        d3.put("preferences", "Heart-friendly low saturated fat");
        map.put("heart_cholesterol", d3);

        return map;
    }

    public List<Map<String, Object>> getAvailableProfilesList() {
        List<Map<String, Object>> list = new ArrayList<>();
        list.add(Map.of("key", "active", "label", "Active Patient Prescription"));
        for (Map<String, Object> demo : DEMO_PROFILES.values()) {
            list.add(Map.of("key", demo.get("profileKey"), "label", demo.get("label")));
        }
        return list;
    }

    private Set<String> mapConditionTokens(String conditionsText, List<String> medicinesList) {
        String text = ((conditionsText != null ? conditionsText : "") + " " + String.join(" ", medicinesList)).toLowerCase();
        Set<String> tags = new LinkedHashSet<>();
        tags.add("general");
        if (RE_DIABETES.matcher(text).find()) tags.add("diabetes");
        if (RE_HYPERTENSION.matcher(text).find()) tags.add("hypertension");
        if (RE_THYROID.matcher(text).find()) tags.add("thyroid");
        if (RE_GASTRIC.matcher(text).find()) tags.add("gastric");
        if (RE_CHOLESTEROL.matcher(text).find()) tags.add("cholesterol");
        return tags;
    }

    private List<String> mapMedicineInteractionTags(List<String> medicinesList) {
        String text = String.join(" ", medicinesList).toLowerCase();
        List<String> tags = new ArrayList<>();
        if (text.contains("metformin")) tags.add("metformin");
        if (text.contains("levothyroxine")) tags.add("levothyroxine");
        if (text.contains("atorvastatin") || text.contains("statin")) tags.add("statin");
        if (text.contains("amlodipine")) tags.add("antihypertensive");
        if (text.contains("pantoprazole")) tags.add("ppi");
        return tags;
    }

    private String getMobilityLevel(String mobilityText) {
        String lower = mobilityText != null ? mobilityText.toLowerCase() : "";
        if (RE_SEATED.matcher(lower).find()) return "seated_only";
        if (RE_LOW_MOB.matcher(lower).find()) return "low_mobility";
        return "moderate_mobility";
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> resolveProfileContext(PatientProfile patientProfile, String profileKey) {
        if (profileKey != null && !"active".equals(profileKey) && DEMO_PROFILES.containsKey(profileKey)) {
            Map<String, Object> demo = new LinkedHashMap<>(DEMO_PROFILES.get(profileKey));
            List<String> conditions = (List<String>) demo.get("conditions");
            List<String> medicines = (List<String>) demo.get("medicines");
            String mobility = String.valueOf(demo.get("mobility"));

            demo.put("conditionTags", new ArrayList<>(mapConditionTokens(String.join(" ", conditions), medicines)));
            demo.put("medicineTags", mapMedicineInteractionTags(medicines));
            demo.put("allergyTokens", List.of());
            demo.put("mobilityLevel", getMobilityLevel(mobility));
            return demo;
        }

        List<Map<String, Object>> meds = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                "SELECT medicine_name, strength, food_instruction FROM medication_schedules WHERE patient_id = ? AND is_active = 1",
                patientProfile.getId()));

        List<String> medNames = new ArrayList<>();
        for (Map<String, Object> m : meds) {
            String mn = m.get("medicine_name") != null ? String.valueOf(m.get("medicine_name")).trim() : "";
            String st = m.get("strength") != null ? String.valueOf(m.get("strength")).trim() : "";
            String joined = st.isEmpty() ? mn : (mn + " " + st).trim();
            if (!joined.isEmpty()) medNames.add(joined);
        }

        List<String> allergyTokens = new ArrayList<>();
        if (patientProfile.getAllergies() != null) {
            for (String s : patientProfile.getAllergies().toLowerCase().split("[,;/]+")) {
                String t = s.trim();
                if (!t.isEmpty() && !"none".equals(t) && !"none reported".equals(t)) {
                    allergyTokens.add(t);
                }
            }
        }

        List<String> conditions = new ArrayList<>();
        if (patientProfile.getKnownHealthConditions() != null && !patientProfile.getKnownHealthConditions().isBlank()) {
            for (String s : patientProfile.getKnownHealthConditions().split(",")) {
                String t = s.trim();
                if (!t.isEmpty()) conditions.add(t);
            }
        }

        Map<String, Object> ctx = new LinkedHashMap<>();
        ctx.put("profileKey", "active");
        ctx.put("label", patientProfile.getFullName() + " – Active Verified Profile");
        ctx.put("isDemo", false);
        ctx.put("conditions", conditions);
        ctx.put("medicines", medNames);
        ctx.put("allergies", allergyTokens.isEmpty() ? List.of("None reported") : allergyTokens);
        ctx.put("mobility", patientProfile.getMobilityLimitations() != null && !patientProfile.getMobilityLimitations().isBlank()
                ? patientProfile.getMobilityLimitations() : "No specific mobility limits recorded");
        ctx.put("preferences", patientProfile.getDietaryPreferences() != null && !patientProfile.getDietaryPreferences().isBlank()
                ? patientProfile.getDietaryPreferences() : "Standard home diet");
        ctx.put("conditionTags", new ArrayList<>(mapConditionTokens(
                patientProfile.getKnownHealthConditions() != null ? patientProfile.getKnownHealthConditions() : "", medNames)));
        ctx.put("medicineTags", mapMedicineInteractionTags(medNames));
        ctx.put("allergyTokens", allergyTokens);
        ctx.put("mobilityLevel", getMobilityLevel(patientProfile.getMobilityLimitations()));
        return ctx;
    }

    @SuppressWarnings("unchecked")
    public Map<String, Object> getFoodSuggestions(PatientProfile patientProfile, String profileKey) {
        Map<String, Object> ctx = resolveProfileContext(patientProfile, profileKey);
        List<String> allergyTokens = (List<String>) ctx.get("allergyTokens");
        List<String> conditionTags = (List<String>) ctx.get("conditionTags");
        List<String> medicineTags = (List<String>) ctx.get("medicineTags");
        List<String> conditions = (List<String>) ctx.get("conditions");

        List<Map<String, Object>> allFoods = JdbcRowHelper.normalizeRows(
                jdbc.queryForList("SELECT * FROM food_suggestions ORDER BY id ASC"));

        List<Map<String, Object>> suggestions = new ArrayList<>();
        for (Map<String, Object> item : allFoods) {
            String contraRaw = item.get("contraindicated_allergens") != null
                    ? String.valueOf(item.get("contraindicated_allergens")).toLowerCase() : "";
            List<String> contra = Arrays.stream(contraRaw.split(","))
                    .map(String::trim).filter(s -> !s.isEmpty()).toList();

            boolean hasConflict = allergyTokens.stream().anyMatch(al ->
                    contra.stream().anyMatch(c -> al.contains(c) || c.contains(al)));
            if (hasConflict) continue;

            String suitableRaw = item.get("suitable_conditions") != null ? String.valueOf(item.get("suitable_conditions")) : "";
            List<String> suitable = Arrays.stream(suitableRaw.split(",")).map(String::trim).toList();
            boolean condMatch = conditionTags.stream().anyMatch(suitable::contains);
            if (!condMatch) continue;

            String interRaw = item.get("medicine_interaction_tags") != null ? String.valueOf(item.get("medicine_interaction_tags")) : "";
            List<String> interTags = Arrays.stream(interRaw.split(",")).map(String::trim).toList();
            List<String> relevantMedMatches = medicineTags.stream().filter(interTags::contains).toList();

            String foodName = item.get("food_name") != null ? String.valueOf(item.get("food_name")) : "";
            String clinicianReviewFlag = null;
            if (conditions.isEmpty() || (relevantMedMatches.contains("levothyroxine") && RE_CURD_RAGI.matcher(foodName).find())) {
                clinicianReviewFlag = "Clinician review advised for timing alongside thyroid or specialized regimens.";
            }

            Map<String, Object> dto = new LinkedHashMap<>();
            dto.put("id", item.get("id"));
            dto.put("foodName", foodName);
            dto.put("whySuggested", item.get("why_suggested"));
            dto.put("generalBenefits", item.get("general_benefits"));
            dto.put("relevantPrecautions", item.get("relevant_precautions"));
            dto.put("clinicianReviewNote", clinicianReviewFlag != null ? clinicianReviewFlag : item.get("requires_clinician_review_for"));
            dto.put("trustedSource", item.get("trusted_source"));
            suggestions.add(dto);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("availableProfiles", getAvailableProfilesList());
        out.put("context", ctx);
        out.put("suggestions", suggestions);
        out.put("safetyNotice",
                "Food Suggestions are general educational options from curated nutrition references and do not replace individualized dietitian or physician care. Medication schedules and food instructions remain unchanged.");
        return out;
    }

    @SuppressWarnings("unchecked")
    public Map<String, Object> getExerciseSuggestions(PatientProfile patientProfile, String profileKey) {
        Map<String, Object> ctx = resolveProfileContext(patientProfile, profileKey);
        String mobilityLevel = String.valueOf(ctx.get("mobilityLevel"));
        List<String> conditionTags = (List<String>) ctx.get("conditionTags");

        List<Map<String, Object>> allExercises = JdbcRowHelper.normalizeRows(
                jdbc.queryForList("SELECT * FROM exercise_suggestions ORDER BY id ASC"));

        List<Map<String, Object>> suggestions = new ArrayList<>();
        for (Map<String, Object> item : allExercises) {
            if ("seated_only".equals(mobilityLevel) && "moderate_mobility".equals(item.get("mobility_compatibility"))) {
                continue;
            }
            String suitableRaw = item.get("suitable_conditions") != null ? String.valueOf(item.get("suitable_conditions")) : "";
            List<String> suitable = Arrays.stream(suitableRaw.split(",")).map(String::trim).toList();
            if (conditionTags.stream().noneMatch(suitable::contains)) continue;

            Map<String, Object> dto = new LinkedHashMap<>();
            dto.put("id", item.get("id"));
            dto.put("exerciseName", item.get("exercise_name"));
            dto.put("generalBenefits", item.get("general_benefits"));
            dto.put("simpleExplanation", item.get("simple_explanation"));
            dto.put("safetyPrecautions", item.get("safety_precautions"));
            dto.put("mobilityCompatibility", item.get("mobility_compatibility"));
            dto.put("clinicianReviewNote", item.get("requires_clinician_review_for"));
            dto.put("trustedSource", item.get("trusted_source"));
            suggestions.add(dto);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("availableProfiles", getAvailableProfilesList());
        out.put("context", ctx);
        out.put("suggestions", suggestions);
        out.put("safetyNotice",
                "Exercise Suggestions focus on gentle, low-impact movement. Stop immediately if you experience dizziness, chest discomfort, or pain, and consult your doctor before starting new physical routines.");
        return out;
    }
}
