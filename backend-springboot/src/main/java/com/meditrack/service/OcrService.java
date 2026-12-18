package com.meditrack.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.meditrack.util.DateTimeUtils;
import com.meditrack.util.JdbcRowHelper;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.imageio.ImageIO;
import net.sourceforge.tess4j.Tesseract;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class OcrService {

    private static final Logger log = LoggerFactory.getLogger(OcrService.class);

    private static final Pattern KNOWN_STRENGTH_RE = Pattern.compile("\\b(\\d+(?:\\.\\d+)?\\s*(?:mg|mcg|g|ml|iu|units?))\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern DOSAGE_RE = Pattern.compile("\\b(\\d+(?:\\.\\d+)?\\s*(?:tablet|tab|tablets|tabs|capsule|cap|capsules|caps|drop|drops|ml|tsp|puff|puffs))\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern DURATION_RE = Pattern.compile("\\b(\\d+)\\s*(?:days?|d)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern WEEKS_RE = Pattern.compile("\\b(\\d+)\\s*weeks?\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern MONTHS_RE = Pattern.compile("\\b(\\d+)\\s*months?\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern TIME_RE = Pattern.compile("\\b([01]?\\d|2[0-3]):([0-5]\\d)\\b");

    private static final Pattern CLINICAL_HEADER_RE = Pattern.compile("\\b(rx|prescription|clinic|hospital|medical|doctor|dr\\.?|physician|mbbs|md|patient|diagnosis|reg\\.?\\s*no|consult)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern MED_FORM_RE = Pattern.compile("\\b(tab\\.?|tablet|tablets|cap\\.?|capsule|capsules|syp\\.?|syrup|inj\\.?|drops|ointment|cream|mg|mcg|iu)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern REGIMEN_RE = Pattern.compile("\\b(1-0-1|1-1-1|1-0-0|0-0-1|0-1-0|od|bd|tds|hs|sos|before\\s*food|after\\s*food|with\\s*food|empty\\s*stomach|once\\s*daily|twice\\s*daily|thrice\\s*daily|days?|morning|afternoon|night|bedtime)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern PACKAGE_RE = Pattern.compile("\\b(tablets?|capsules?|composition|each\\s+film|coated|uncoated|mfg|exp|batch|b\\.?no|mrp|pharma|laboratories|ip|bp|usp|schedule\\s+h|store\\s+in|keep\\s+out|dosage|azithromycin|paracetamol|metformin|amlodipine|atorvastatin|pantoprazole|levothyroxine)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern ANTIBIOTIC_RE = Pattern.compile("\\b(azithromycin|amoxicillin|augmentin|cefixime|ciprofloxacin|doxycycline|ofloxacin|antibiotic)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern DOCTOR_LINE_RE = Pattern.compile("(?:^|\\n)\\s*(Dr\\.?\\s+[A-Za-z][A-Za-z.\\s]{2,40})", Pattern.CASE_INSENSITIVE);

    private static final List<String> KNOWN_MANUFACTURERS = List.of(
            "Cipla", "Sun Pharma", "Lupin", "Dr. Reddy", "Abbott", "GSK", "Torrent",
            "Mankind", "Intas", "Zydus", "Alkem", "Aristo", "Micro Labs", "USV", "Pfizer", "Sanofi"
    );

    private record CommonMed(
            String name, String generic, List<String> brands,
            String defaultStrength, String defaultDosage, String defaultFrequency, String defaultFood,
            String defaultMorning, String defaultAfternoon, String defaultNight,
            int defaultDuration, boolean isAntibiotic,
            String defaultUses, String defaultFoodInfo, String defaultSideEffects, String defaultPrecautions) {}

    private static final List<CommonMed> COMMON_CLINICAL_MEDICINES = List.of(
            new CommonMed("Azithromycin", "Azithromycin Dihydrate", List.of("Azicip", "Azee", "Azithral", "Zithromax"),
                    "500 mg", "1 Tablet", "Once Daily", "After Food", "09:00", "", "", 5, true,
                    "Macrolide antibiotic prescribed for respiratory, ear, throat, and skin bacterial infections.",
                    "May be taken after food to minimize stomach upset; take at the same time daily.",
                    "Mild nausea, loose stools, abdominal cramping, or headache.",
                    "Complete the full prescribed antibiotic course even if symptoms improve early. Inform your doctor of heart rhythm or liver conditions."),
            new CommonMed("Paracetamol", "Acetaminophen", List.of("Dolo 650", "Dolo", "Crocin", "Calpol", "Tylenol"),
                    "650 mg", "1 Tablet", "Twice Daily", "After Food", "09:00", "", "21:00", 5, false,
                    "Analgesic and antipyretic commonly used for fever and mild-to-moderate body ache.",
                    "May be taken with or after food; avoid alcohol while using regularly.",
                    "Well tolerated at prescribed doses; rare skin rash or mild gastric discomfort.",
                    "Do not exceed maximum daily paracetamol dose across combination medicines; consult a doctor if liver disease exists."),
            new CommonMed("Metformin", "Metformin Hydrochloride", List.of("Glycomet", "Glucophage", "Obimet"),
                    "500 mg", "1 Tablet", "Twice Daily", "After Food", "09:00", "", "21:00", 30, false,
                    "Helps control blood glucose levels in adults with Type 2 diabetes.",
                    "Take with or immediately after meals to reduce stomach discomfort.",
                    "Mild nausea, stomach upset, metallic taste, or loose stools initially.",
                    "Stay hydrated and inform your doctor prior to contrast imaging procedures or if severe vomiting occurs."),
            new CommonMed("Amlodipine", "Amlodipine Besylate", List.of("Amlong", "Norvasc", "Stamlo"),
                    "5 mg", "1 Tablet", "Once Daily", "After Food", "09:00", "", "", 30, false,
                    "Calcium channel blocker used to manage high blood pressure and angina.",
                    "Can be taken with or after food at a consistent time each morning.",
                    "Mild ankle swelling, flushing, or dizziness when standing up rapidly.",
                    "Rise slowly from sitting or lying positions and do not stop abruptly without medical advice."),
            new CommonMed("Levothyroxine", "Levothyroxine Sodium", List.of("Thyronorm", "Eltroxin", "Synthroid"),
                    "50 mcg", "1 Tablet", "Once Daily", "Empty Stomach", "06:30", "", "", 30, false,
                    "Thyroid hormone replacement therapy for hypothyroidism.",
                    "Take on an empty stomach with plain water 30–60 minutes before breakfast.",
                    "Uncommon at proper doses; excess dose may cause palpitations, tremor, or restlessness.",
                    "Keep at least 4 hours apart from calcium or iron supplements and keep brand consistent."),
            new CommonMed("Pantoprazole", "Pantoprazole Sodium", List.of("Pan 40", "Pan", "Pantocid", "Protonix"),
                    "40 mg", "1 Tablet", "Once Daily", "Before Food", "07:30", "", "", 15, false,
                    "Proton pump inhibitor that reduces excess stomach acid in GERD and gastritis.",
                    "Typically taken 30–60 minutes before breakfast on an empty stomach.",
                    "Mild headache, gas, or occasional mild nausea.",
                    "Long-term continuous use should be reviewed periodically by your physician."),
            new CommonMed("Atorvastatin", "Atorvastatin Calcium", List.of("Atorva", "Lipitor", "Tonact"),
                    "10 mg", "1 Tablet", "Once Daily", "After Food", "", "", "21:00", 30, false,
                    "Statin prescribed to lower LDL cholesterol and triglycerides.",
                    "Take at the same time each evening after food; avoid excess grapefruit juice.",
                    "Mild muscle ache, slight headache, or digestive upset.",
                    "Report unexplained muscle pain, tenderness, or dark urine promptly."),
            new CommonMed("Vitamin D3", "Cholecalciferol", List.of("Uprise-D3", "Calcirol", "D-Rise"),
                    "1000 IU", "1 Capsule", "Once Daily", "With Food", "", "14:00", "", 30, false,
                    "Supports bone health, calcium absorption, and Vitamin D sufficiency.",
                    "Best absorbed with a main meal containing healthy fats.",
                    "Usually well tolerated; avoid exceeding prescribed high-dose schedules.",
                    "Do not take high-dose weekly capsules daily."),
            new CommonMed("Telmisartan", "Telmisartan", List.of("Telma", "Telsartan", "Micardis"),
                    "40 mg", "1 Tablet", "Once Daily", "After Food", "09:00", "", "", 30, false,
                    "ARB antihypertensive used to manage blood pressure.",
                    "Can be taken with or after food consistently every day.",
                    "Mild dizziness or fatigue initially.",
                    "Monitor blood pressure regularly and avoid potassium supplements unless advised."),
            new CommonMed("Glimepiride", "Glimepiride", List.of("Amaryl", "Glimestar"),
                    "2 mg", "1 Tablet", "Once Daily", "Before Food", "08:00", "", "", 30, false,
                    "Helps stimulate insulin release for Type 2 diabetes control.",
                    "Take shortly before breakfast or first main meal; never skip meals afterward.",
                    "Low blood sugar symptoms (sweating, shakiness) if a meal is delayed.",
                    "Keep a quick source of glucose handy and monitor blood sugar as advised."),
            new CommonMed("Aspirin", "Acetylsalicylic Acid", List.of("Ecosprin", "Disprin"),
                    "75 mg", "1 Tablet", "Once Daily", "After Food", "", "14:00", "", 30, false,
                    "Low-dose antiplatelet prescribed for cardiovascular protection.",
                    "Take after food with water to minimize stomach irritation.",
                    "Mild heartburn or easy bruising.",
                    "Inform your doctor before dental or surgical procedures or if dark stools occur."),
            new CommonMed("Rosuvastatin", "Rosuvastatin Calcium", List.of("Rosuvas", "Crestor", "Rozavel"),
                    "10 mg", "1 Tablet", "Once Daily", "After Food", "", "", "21:00", 30, false,
                    "Cholesterol-lowering statin supporting cardiovascular health.",
                    "Can be taken after dinner at the same time daily.",
                    "Mild muscle stiffness or headache.",
                    "Report persistent muscle weakness or pain to your clinician."),
            new CommonMed("Omeprazole", "Omeprazole", List.of("Omez", "Prilosec"),
                    "20 mg", "1 Capsule", "Once Daily", "Before Food", "07:30", "", "", 15, false,
                    "Reduces excess stomach acid for acidity and reflux.",
                    "Take 30 minutes before breakfast.",
                    "Mild headache or abdominal gas.",
                    "Swallow capsule whole without crushing."),
            new CommonMed("Amoxicillin", "Amoxicillin", List.of("Mox", "Augmentin", "Novamox"),
                    "500 mg", "1 Capsule", "Twice Daily", "After Food", "09:00", "", "21:00", 5, true,
                    "Penicillin antibiotic prescribed for bacterial infections.",
                    "Take after food to minimize stomach upset.",
                    "Mild nausea or loose stools.",
                    "Check penicillin allergy history before taking and complete the full course."),
            new CommonMed("Cetirizine", "Cetirizine Hydrochloride", List.of("Cetzine", "Zyrtec", "Okacet"),
                    "10 mg", "1 Tablet", "Once Daily", "After Food", "", "", "21:00", 5, false,
                    "Antihistamine for sneezing, itching, and seasonal allergies.",
                    "Usually taken in the evening after dinner with or without food.",
                    "Mild drowsiness or dry mouth.",
                    "Use caution when driving or operating machinery if drowsy.")
    );

    private record CatalogMatch(Map<String, Object> dbItem, CommonMed commonItem, String matchedToken) {}
    private record OcrOutput(String text, int confidence, String notice) {}

    private final JdbcTemplate jdbc;
    private final UploadStorageService storageService;
    private final ObjectMapper objectMapper;
    private final String geminiApiKey;
    private final HttpClient httpClient;

    public OcrService(
            JdbcTemplate jdbc,
            UploadStorageService storageService,
            ObjectMapper objectMapper,
            @Value("${app.gemini-api-key:}") String geminiApiKey) {
        this.jdbc = jdbc;
        this.storageService = storageService;
        this.objectMapper = objectMapper;
        this.geminiApiKey = geminiApiKey != null ? geminiApiKey.trim() : "";
        this.httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    }

    private List<Map<String, Object>> getAllKnownCatalog() {
        return JdbcRowHelper.normalizeRows(jdbc.queryForList("SELECT * FROM medicine_information"));
    }

    private CatalogMatch findCatalogOrCommonMatch(String text, List<Map<String, Object>> dbCatalog) {
        String lower = text != null ? text.toLowerCase() : "";
        Map<String, Object> dbItem = null;
        CommonMed commonItem = null;
        String matchedToken = "";

        for (Map<String, Object> item : dbCatalog) {
            List<String> names = new ArrayList<>();
            if (item.get("medicine_name") != null) names.add(String.valueOf(item.get("medicine_name")));
            if (item.get("generic_name") != null) names.add(String.valueOf(item.get("generic_name")));
            if (item.get("brand_examples") != null) {
                for (String b : String.valueOf(item.get("brand_examples")).split(",")) {
                    if (!b.isBlank()) names.add(b.trim());
                }
            }
            for (String n : names) {
                if (n.length() >= 3 && lower.contains(n.toLowerCase())) {
                    dbItem = item;
                    matchedToken = n;
                    break;
                }
            }
            if (dbItem != null) break;
        }

        for (CommonMed c : COMMON_CLINICAL_MEDICINES) {
            List<String> tokens = new ArrayList<>();
            tokens.add(c.name());
            tokens.add(c.generic());
            tokens.addAll(c.brands());
            for (String tok : tokens) {
                if (tok.length() >= 3 && lower.contains(tok.toLowerCase())) {
                    commonItem = c;
                    if (matchedToken.isEmpty()) matchedToken = tok;
                    break;
                }
            }
            if (commonItem != null) break;
        }

        if (dbItem == null && commonItem == null) return null;
        return new CatalogMatch(dbItem, commonItem, matchedToken);
    }

    private String detectManufacturerBrand(String rawText) {
        String lower = rawText != null ? rawText.toLowerCase() : "";
        for (String mfg : KNOWN_MANUFACTURERS) {
            if (lower.contains(mfg.toLowerCase())) return mfg;
        }
        return "";
    }

    private String extractMedicineNameFromLine(String line) {
        if (line == null) return "";
        String cleaned = line.replaceAll("^\\d+[).\\s-]+", "")
                .replaceAll("(?i)\\b(tab\\.?|tablet|tablets|cap\\.?|capsule|capsules|syp\\.?|syrup|inj\\.?)\\b", "");
        cleaned = cleaned.split("(?i)\\b\\d+(?:\\.\\d+)?\\s*(?:mg|mcg|g|ml|iu|units?)\\b", 2)[0];
        cleaned = cleaned.replaceAll("[-:]+$", "").trim();
        if (cleaned.length() < 3 || cleaned.length() > 60) return "";
        return cleaned;
    }

    private Map<String, String> applyDefaultTimingsFromFrequency(
            String frequency, String foodInstruction, String explicitM, String explicitA, String explicitN) {
        String m = explicitM != null ? explicitM : "";
        String a = explicitA != null ? explicitA : "";
        String n = explicitN != null ? explicitN : "";
        if (!m.isEmpty() || !a.isEmpty() || !n.isEmpty()) {
            return Map.of("morning", m, "afternoon", a, "night", n);
        }
        String freq = (frequency != null ? frequency : "Once Daily").toLowerCase();
        if (freq.contains("thrice") || freq.contains("3")) {
            return Map.of("morning", "09:00", "afternoon", "14:00", "night", "21:00");
        }
        if (freq.contains("twice") || freq.contains("2")) {
            return Map.of("morning", "09:00", "afternoon", "", "night", "21:00");
        }
        if ("Empty Stomach".equals(foodInstruction)) {
            return Map.of("morning", "06:30", "afternoon", "", "night", "");
        }
        if ("Before Food".equals(foodInstruction)) {
            return Map.of("morning", "07:30", "afternoon", "", "night", "");
        }
        return Map.of("morning", "09:00", "afternoon", "", "night", "");
    }

    private Map<String, Object> enrichEntryWithDefaults(
            String medicineName, String brand, String strength, String dosage,
            String frequency, String foodInstruction,
            String morningTiming, String afternoonTiming, String nightTiming,
            Integer durationDays, String doctorInstructions,
            CatalogMatch matchInfo, String rawText) {

        String today = DateTimeUtils.todayISTString();
        CommonMed common = matchInfo != null ? matchInfo.commonItem() : null;
        Map<String, Object> db = matchInfo != null ? matchInfo.dbItem() : null;
        Set<String> uncertainFields = new LinkedHashSet<>();

        String finalMedName = !isBlank(medicineName) ? medicineName
                : (db != null && db.get("medicine_name") != null ? String.valueOf(db.get("medicine_name"))
                : (common != null ? common.name() : ""));
        if (finalMedName.isEmpty()) uncertainFields.add("medicine_name");

        String finalBrand = !isBlank(brand) ? brand : "";
        if (finalBrand.isEmpty()) {
            String mfg = detectManufacturerBrand(rawText);
            String catalogBrand = "";
            if (db != null && db.get("brand_examples") != null) {
                catalogBrand = String.valueOf(db.get("brand_examples")).split(",")[0].trim();
            } else if (common != null && !common.brands().isEmpty()) {
                catalogBrand = common.brands().get(0);
            }
            if (!catalogBrand.isEmpty() && !mfg.isEmpty()) finalBrand = catalogBrand + " (" + mfg + ")";
            else if (!catalogBrand.isEmpty()) finalBrand = catalogBrand;
            else if (!mfg.isEmpty()) finalBrand = mfg;
            else finalBrand = "Standard Generic";
            uncertainFields.add("brand");
        }

        String dbStrength = db != null && db.get("standard_strengths") != null
                ? String.valueOf(db.get("standard_strengths")).split(",")[0].trim() : "";
        String finalStrength = !isBlank(strength) ? strength
                : (common != null ? common.defaultStrength()
                : (!dbStrength.isEmpty() ? dbStrength : "500 mg"));
        if (isBlank(strength)) uncertainFields.add("strength");

        String finalDosage = !isBlank(dosage) ? dosage : (common != null ? common.defaultDosage() : "1 Tablet");
        if (isBlank(dosage)) uncertainFields.add("dosage");

        String finalFood = !isBlank(foodInstruction) ? foodInstruction : (common != null ? common.defaultFood() : "After Food");
        String finalFrequency = !isBlank(frequency) ? frequency : (common != null ? common.defaultFrequency() : "Once Daily");
        if (isBlank(frequency)) uncertainFields.add("frequency");

        Map<String, String> finalTimings;
        if (!isBlank(morningTiming) || !isBlank(afternoonTiming) || !isBlank(nightTiming)) {
            finalTimings = Map.of(
                    "morning", morningTiming != null ? morningTiming : "",
                    "afternoon", afternoonTiming != null ? afternoonTiming : "",
                    "night", nightTiming != null ? nightTiming : "");
        } else {
            if (common != null && finalFrequency.equals(common.defaultFrequency())) {
                finalTimings = Map.of(
                        "morning", common.defaultMorning(),
                        "afternoon", common.defaultAfternoon(),
                        "night", common.defaultNight());
            } else {
                finalTimings = applyDefaultTimingsFromFrequency(finalFrequency, finalFood, "", "", "");
            }
            uncertainFields.add("timings");
        }

        boolean isAntibiotic = (common != null && common.isAntibiotic())
                || ANTIBIOTIC_RE.matcher(finalMedName + " " + (rawText != null ? rawText : "")).find();
        int finalDuration = durationDays != null && durationDays > 0 ? durationDays
                : (common != null ? common.defaultDuration() : (isAntibiotic ? 5 : 30));
        if (durationDays == null || durationDays <= 0) uncertainFields.add("duration_days");

        String finalInstructions = !isBlank(doctorInstructions) ? doctorInstructions
                : "Take " + finalDosage.toLowerCase() + " " + finalFood.toLowerCase() + " as prescribed.";

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("medicine_info_id", db != null ? db.get("id") : null);
        out.put("medicine_name", finalMedName);
        out.put("brand", finalBrand);
        out.put("strength", finalStrength);
        out.put("dosage", finalDosage);
        out.put("frequency", finalFrequency);
        out.put("morning_timing", finalTimings.get("morning"));
        out.put("afternoon_timing", finalTimings.get("afternoon"));
        out.put("night_timing", finalTimings.get("night"));
        out.put("food_instruction", finalFood);
        out.put("duration_days", finalDuration);
        out.put("start_date", today);
        out.put("end_date", DateTimeUtils.todayIST().plusDays(finalDuration).toString());
        out.put("doctor_instructions", finalInstructions);
        out.put("uncertain_fields", new ArrayList<>(uncertainFields));
        out.put("needs_manual_verification", true);
        return out;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> tryGeminiVisionAnalysis(Path filePath, String mimeType, String mode) {
        if (geminiApiKey.isEmpty() || "application/pdf".equals(mimeType)) return null;
        try {
            byte[] bytes = Files.readAllBytes(filePath);
            String imgBase64 = Base64.getEncoder().encodeToString(bytes);
            String prompt = "medicine_scan".equals(mode)
                    ? """
                      Analyze this image strictly. Determine if it is an authentic medicine packaging (tablet strip, blister pack, bottle, or medicine box). Return ONLY valid JSON:
                      {"isValid": boolean, "rejectionReason": string|null, "medicineName": string, "brand": string, "strength": string, "dosage": string, "frequency": "Once Daily"|"Twice Daily"|"Thrice Daily", "foodInstruction": "Before Food"|"After Food"|"With Food"|"Empty Stomach", "morningTiming": "HH:MM"|"", "afternoonTiming": "HH:MM"|"", "nightTiming": "HH:MM"|"", "durationDays": number, "uses": string, "foodInfo": string, "commonSideEffects": string, "importantPrecautions": string, "rawText": string}
                      """
                    : """
                      Analyze this image strictly. Determine if it is an authentic medical prescription from a doctor/clinic. Selfies, scenery, food, random objects, or blank images must have isValid=false. Return ONLY valid JSON:
                      {"isValid": boolean, "rejectionReason": string|null, "doctorName": string|null, "rawText": string, "medicines": [{"medicine_name": string, "brand": string, "strength": string, "dosage": string, "frequency": string, "food_instruction": "Before Food"|"After Food"|"With Food"|"Empty Stomach"|"Anytime", "morning_timing": "HH:MM"|"", "afternoon_timing": "HH:MM"|"", "night_timing": "HH:MM"|"", "duration_days": number|null, "doctor_instructions": string, "uncertain_fields": string[]}]}
                      """;

            Map<String, Object> payload = Map.of(
                    "contents", List.of(Map.of("parts", List.of(
                            Map.of("text", prompt),
                            Map.of("inline_data", Map.of("mime_type", mimeType, "data", imgBase64))
                    ))),
                    "generationConfig", Map.of("responseMimeType", "application/json")
            );

            String url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key="
                    + URLEncoder.encode(geminiApiKey, StandardCharsets.UTF_8);

            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                    .header("Content-Type", "application/json")
                    .timeout(Duration.ofSeconds(20))
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(payload)))
                    .build();

            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) return null;

            JsonNode root = objectMapper.readTree(resp.body());
            JsonNode textNode = root.path("candidates").path(0).path("content").path("parts").path(0).path("text");
            if (textNode.isMissingNode() || textNode.asText().isBlank()) return null;
            return objectMapper.readValue(textNode.asText(), new TypeReference<>() {});
        } catch (Exception e) {
            log.warn("[Vision API fallback to Tesseract] {}", e.getMessage());
            return null;
        }
    }

    private OcrOutput extractTextFromImage(Path filePath, String mimeType) {
        if ("application/pdf".equals(mimeType)) {
            return new OcrOutput("", 0,
                    "PDF stored securely. Automatic image OCR runs on JPG/PNG/WEBP images; please review extracted fields.");
        }
        try {
            Tesseract tesseract = new Tesseract();
            tesseract.setDatapath(storageService.getBackendDir().toString());
            tesseract.setLanguage("eng");
            String result;
            BufferedImage rawImg = ImageIO.read(filePath.toFile());
            if (rawImg != null) {
                BufferedImage rgbImg = new BufferedImage(rawImg.getWidth(), rawImg.getHeight(), BufferedImage.TYPE_INT_RGB);
                Graphics2D g = rgbImg.createGraphics();
                g.setColor(Color.WHITE);
                g.fillRect(0, 0, rawImg.getWidth(), rawImg.getHeight());
                g.drawImage(rawImg, 0, 0, null);
                g.dispose();
                result = tesseract.doOCR(rgbImg);
            } else {
                result = tesseract.doOCR(filePath.toFile());
            }
            String text = result != null ? result.trim() : "";
            int confidence = text.length() >= 8 ? 75 : 0;
            return new OcrOutput(text, confidence, null);
        } catch (Throwable t) {
            log.warn("[OCR Error] {}", t.getMessage());
            return new OcrOutput("", 0, "OCR engine could not read this image clearly.");
        }
    }

    public Map<String, Object> validateAndParsePrescription(Path filePath, String mimeType) {
        Map<String, Object> vision = tryGeminiVisionAnalysis(filePath, mimeType, "prescription_scan");
        if (vision != null) {
            if (!Boolean.TRUE.equals(vision.get("isValid"))) {
                return invalidResult(
                        "Invalid Image: Please upload a clear photo of a doctor's prescription",
                        strOrEmpty(vision.get("rawText")), 0);
            }
            List<Map<String, Object>> dbCatalog = getAllKnownCatalog();
            List<Map<String, Object>> meds = new ArrayList<>();
            if (vision.get("medicines") instanceof List<?> rawList) {
                for (Object obj : rawList) {
                    if (obj instanceof Map<?, ?> m) {
                        String medName = strOrEmpty(m.get("medicine_name"));
                        CatalogMatch matchInfo = findCatalogOrCommonMatch(medName, dbCatalog);
                        Integer dur = m.get("duration_days") instanceof Number n ? n.intValue() : null;
                        meds.add(enrichEntryWithDefaults(
                                medName, strOrEmpty(m.get("brand")), strOrEmpty(m.get("strength")),
                                strOrEmpty(m.get("dosage")), strOrEmpty(m.get("frequency")), strOrEmpty(m.get("food_instruction")),
                                strOrEmpty(m.get("morning_timing")), strOrEmpty(m.get("afternoon_timing")), strOrEmpty(m.get("night_timing")),
                                dur, strOrEmpty(m.get("doctor_instructions")), matchInfo, strOrEmpty(vision.get("rawText"))));
                    }
                }
            }
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("isValid", true);
            out.put("doctorName", vision.get("doctorName"));
            out.put("ocrRawText", strOrEmpty(vision.get("rawText")));
            out.put("ocrConfidence", 92);
            out.put("ocrNotice", null);
            out.put("extractedMedicines", meds);
            return out;
        }

        OcrOutput ocr = extractTextFromImage(filePath, mimeType);
        if ("application/pdf".equals(mimeType)) {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("isValid", true);
            out.put("doctorName", null);
            out.put("ocrRawText", ocr.text());
            out.put("ocrConfidence", ocr.confidence());
            out.put("ocrNotice", ocr.notice());
            out.put("extractedMedicines", parsePrescriptionText(""));
            return out;
        }

        String rawText = ocr.text();
        String alpha = rawText.replaceAll("[^a-zA-Z0-9]", "");
        List<Map<String, Object>> dbCatalog = getAllKnownCatalog();

        boolean hasHeader = CLINICAL_HEADER_RE.matcher(rawText).find();
        boolean hasMedForm = MED_FORM_RE.matcher(rawText).find();
        boolean hasRegimen = REGIMEN_RE.matcher(rawText).find();
        boolean hasStrength = KNOWN_STRENGTH_RE.matcher(rawText).find();
        boolean hasCatalogMatch = Arrays.stream(rawText.split("\\r?\\n"))
                .anyMatch(line -> findCatalogOrCommonMatch(line, dbCatalog) != null);

        int signalCount = (hasHeader ? 1 : 0) + (hasMedForm ? 1 : 0) + (hasRegimen ? 1 : 0)
                + (hasStrength ? 1 : 0) + (hasCatalogMatch ? 1 : 0);

        boolean isPrescription = alpha.length() >= 14
                && (signalCount >= 2 || (hasCatalogMatch && (hasStrength || hasRegimen || hasHeader)));

        if (!isPrescription) {
            return invalidResult("Invalid Image: Please upload a clear photo of a doctor's prescription", rawText, ocr.confidence());
        }

        List<Map<String, Object>> extractedMedicines = parsePrescriptionText(rawText);
        Matcher docMatch = DOCTOR_LINE_RE.matcher(rawText);
        String doctorName = docMatch.find() ? docMatch.group(1).trim() : null;

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("isValid", true);
        out.put("doctorName", doctorName);
        out.put("ocrRawText", rawText);
        out.put("ocrConfidence", ocr.confidence());
        out.put("ocrNotice", ocr.confidence() < 60
                ? "Some OCR text had low clarity. Highlighted fields should be verified carefully."
                : ocr.notice());
        out.put("extractedMedicines", extractedMedicines);
        return out;
    }

    public List<Map<String, Object>> parsePrescriptionText(String rawText) {
        List<String> lines = Arrays.stream((rawText != null ? rawText : "").split("\\r?\\n"))
                .map(String::trim).filter(s -> !s.isEmpty()).toList();
        List<Map<String, Object>> dbCatalog = getAllKnownCatalog();
        List<Map<String, Object>> candidates = new ArrayList<>();

        for (String line : lines) {
            Matcher strengthMatch = KNOWN_STRENGTH_RE.matcher(line);
            boolean hasStrength = strengthMatch.find();
            Matcher dosageMatch = DOSAGE_RE.matcher(line);
            boolean hasDosage = dosageMatch.find();
            Matcher durationMatch = DURATION_RE.matcher(line);
            Matcher weeksMatch = WEEKS_RE.matcher(line);
            Matcher monthsMatch = MONTHS_RE.matcher(line);
            CatalogMatch matchInfo = findCatalogOrCommonMatch(line, dbCatalog);
            boolean hasMedPrefix = Pattern.compile("\\b(tab\\.?|tablet|tablets|cap\\.?|capsule|capsules|syp\\.?|syrup|inj\\.?)\\b", Pattern.CASE_INSENSITIVE).matcher(line).find();

            if (matchInfo != null || hasStrength || hasDosage || (hasMedPrefix && REGIMEN_RE.matcher(line).find())) {
                String foodInstruction = "";
                if (Pattern.compile("empty\\s*stomach", Pattern.CASE_INSENSITIVE).matcher(line).find()) foodInstruction = "Empty Stomach";
                else if (Pattern.compile("before\\s*food|\\bac\\b", Pattern.CASE_INSENSITIVE).matcher(line).find()) foodInstruction = "Before Food";
                else if (Pattern.compile("with\\s*food|with\\s*meal", Pattern.CASE_INSENSITIVE).matcher(line).find()) foodInstruction = "With Food";
                else if (Pattern.compile("after\\s*food|\\bpc\\b", Pattern.CASE_INSENSITIVE).matcher(line).find()) foodInstruction = "After Food";

                String morning = "", afternoon = "", night = "", frequency = "";
                if (Pattern.compile("\\b1-0-1\\b|twice\\s*daily|\\bbd\\b", Pattern.CASE_INSENSITIVE).matcher(line).find()) {
                    frequency = "Twice Daily"; morning = "09:00"; night = "21:00";
                } else if (Pattern.compile("\\b1-1-1\\b|thrice\\s*daily|\\btds\\b", Pattern.CASE_INSENSITIVE).matcher(line).find()) {
                    frequency = "Thrice Daily"; morning = "09:00"; afternoon = "14:00"; night = "21:00";
                } else if (Pattern.compile("\\b1-0-0\\b|\\bmorning\\b|\\bod\\b|once\\s*daily", Pattern.CASE_INSENSITIVE).matcher(line).find()) {
                    frequency = "Once Daily";
                    morning = "Empty Stomach".equals(foodInstruction) ? "06:30"
                            : "Before Food".equals(foodInstruction) ? "07:30" : "09:00";
                } else if (Pattern.compile("\\b0-1-0\\b|\\bafternoon\\b", Pattern.CASE_INSENSITIVE).matcher(line).find()) {
                    frequency = "Once Daily"; afternoon = "14:00";
                } else if (Pattern.compile("\\b0-0-1\\b|\\bnight\\b|bedtime|\\bhs\\b", Pattern.CASE_INSENSITIVE).matcher(line).find()) {
                    frequency = "Once Daily"; night = "21:00";
                } else {
                    List<String> times = new ArrayList<>();
                    Matcher tm = TIME_RE.matcher(line);
                    while (tm.find()) {
                        String hh = tm.group(1).length() == 1 ? "0" + tm.group(1) : tm.group(1);
                        times.add(hh + ":" + tm.group(2));
                    }
                    if (!times.isEmpty()) {
                        morning = times.get(0);
                        afternoon = times.size() > 1 ? times.get(1) : "";
                        night = times.size() > 2 ? times.get(2) : "";
                        frequency = times.size() == 2 ? "Twice Daily" : (times.size() >= 3 ? "Thrice Daily" : "Once Daily");
                    }
                }

                Integer durationDays = null;
                if (durationMatch.find()) durationDays = Integer.parseInt(durationMatch.group(1));
                else if (weeksMatch.find()) durationDays = Integer.parseInt(weeksMatch.group(1)) * 7;
                else if (monthsMatch.find()) durationDays = Integer.parseInt(monthsMatch.group(1)) * 30;

                String medicineName = "";
                String brand = "";
                if (matchInfo != null && matchInfo.dbItem() != null) {
                    medicineName = String.valueOf(matchInfo.dbItem().get("medicine_name"));
                    if (!matchInfo.matchedToken().equalsIgnoreCase(medicineName)) brand = matchInfo.matchedToken();
                } else if (matchInfo != null && matchInfo.commonItem() != null) {
                    medicineName = matchInfo.commonItem().name();
                    if (!matchInfo.matchedToken().equalsIgnoreCase(medicineName)) brand = matchInfo.matchedToken();
                } else {
                    medicineName = extractMedicineNameFromLine(line);
                }

                candidates.add(enrichEntryWithDefaults(
                        medicineName, brand,
                        hasStrength ? strengthMatch.group(1) : "",
                        hasDosage ? dosageMatch.group(1) : "",
                        frequency, foodInstruction, morning, afternoon, night,
                        durationDays, line, matchInfo, line));
            }
        }

        if (candidates.isEmpty()) {
            String fallbackInstr = !isBlank(rawText)
                    ? String.join(" | ", lines.subList(0, Math.min(3, lines.size()))) : "";
            candidates.add(enrichEntryWithDefaults(
                    "", "", "", "", "Once Daily", "After Food", "09:00", "", "", 5,
                    fallbackInstr, null, rawText));
        }
        return candidates;
    }

    public Map<String, Object> validateAndAnalyzeMedicinePackaging(Path filePath, String mimeType) {
        List<Map<String, Object>> dbCatalog = getAllKnownCatalog();
        Map<String, Object> vision = tryGeminiVisionAnalysis(filePath, mimeType, "medicine_scan");
        if (vision != null) {
            if (!Boolean.TRUE.equals(vision.get("isValid"))) {
                return Map.of("isValid", false,
                        "error", "Invalid Image: Please upload a clear photo of a medicine strip, bottle, or packaging");
            }
            CatalogMatch matchInfo = findCatalogOrCommonMatch(
                    strOrEmpty(vision.get("medicineName")) + " " + strOrEmpty(vision.get("brand")), dbCatalog);
            Integer dur = vision.get("durationDays") instanceof Number n ? n.intValue() : null;
            Map<String, Object> enriched = enrichEntryWithDefaults(
                    strOrEmpty(vision.get("medicineName")), strOrEmpty(vision.get("brand")), strOrEmpty(vision.get("strength")),
                    strOrEmpty(vision.get("dosage")), strOrEmpty(vision.get("frequency")), strOrEmpty(vision.get("foodInstruction")),
                    strOrEmpty(vision.get("morningTiming")), strOrEmpty(vision.get("afternoonTiming")), strOrEmpty(vision.get("nightTiming")),
                    dur, strOrEmpty(vision.get("foodInfo")), matchInfo, strOrEmpty(vision.get("rawText")));

            Map<String, Object> extracted = buildMedicineExtractedMap(
                    enriched,
                    orDefault(vision.get("uses"), "Verify therapeutic uses on printed leaflet."),
                    orDefault(vision.get("foodInfo"), "Consult label or doctor regarding meal timing."),
                    orDefault(vision.get("commonSideEffects"), "Check package insert for potential side effects."),
                    orDefault(vision.get("importantPrecautions"), "Confirm exact strength and expiry date before taking."));

            Map<String, Object> out = new LinkedHashMap<>();
            out.put("isValid", true);
            out.put("ocrRawText", strOrEmpty(vision.get("rawText")));
            out.put("ocrConfidence", 92);
            out.put("medicineInfoId", enriched.get("medicine_info_id"));
            out.put("extracted", extracted);
            return out;
        }

        OcrOutput ocr = extractTextFromImage(filePath, mimeType);
        String rawText = ocr.text();
        String alpha = rawText.replaceAll("[^a-zA-Z0-9]", "");
        List<String> lines = Arrays.stream(rawText.split("\\r?\\n")).map(String::trim).filter(s -> !s.isEmpty()).toList();
        CatalogMatch matched = findCatalogOrCommonMatch(rawText, dbCatalog);

        boolean hasPackageCues = PACKAGE_RE.matcher(rawText).find() || MED_FORM_RE.matcher(rawText).find();
        boolean hasStrength = KNOWN_STRENGTH_RE.matcher(rawText).find();
        boolean isValidPkg = alpha.length() >= 8 && (matched != null || (hasPackageCues && hasStrength) || (hasPackageCues && alpha.length() >= 18));

        if (!isValidPkg) {
            return Map.of("isValid", false,
                    "error", "Invalid Image: Please upload a clear photo of a medicine strip, bottle, or packaging");
        }

        Matcher strengthMatch = KNOWN_STRENGTH_RE.matcher(rawText);
        String foundStrength = strengthMatch.find() ? strengthMatch.group(1) : "";
        Matcher dosageMatch = DOSAGE_RE.matcher(rawText);
        String foundDosage = dosageMatch.find() ? dosageMatch.group(1) : "";

        Map<String, Object> dbItem = matched != null ? matched.dbItem() : null;
        CommonMed commonItem = matched != null ? matched.commonItem() : null;

        String detectedName;
        if (dbItem != null && dbItem.get("medicine_name") != null) {
            detectedName = String.valueOf(dbItem.get("medicine_name"));
        } else if (commonItem != null) {
            detectedName = commonItem.name();
        } else {
            String bestLine = lines.stream()
                    .filter(l -> KNOWN_STRENGTH_RE.matcher(l).find() || MED_FORM_RE.matcher(l).find())
                    .findFirst().orElse(lines.isEmpty() ? "" : lines.get(0));
            detectedName = extractMedicineNameFromLine(bestLine);
        }

        String detectedBrand = "";
        if (matched != null && !matched.matchedToken().equalsIgnoreCase(detectedName)) {
            detectedBrand = matched.matchedToken();
        }

        String defaultFoodDoc = commonItem != null ? commonItem.defaultFoodInfo()
                : (dbItem != null ? strOrEmpty(dbItem.get("food_interactions")) : "");

        Map<String, Object> enriched = enrichEntryWithDefaults(
                detectedName, detectedBrand, foundStrength, foundDosage,
                "", "", "", "", "", null, defaultFoodDoc, matched, rawText);

        String uses = orDefault(dbItem != null ? dbItem.get("general_uses") : null,
                commonItem != null ? commonItem.defaultUses() : "Verify therapeutic uses on the printed medicine leaflet.");
        String foodInfo = orDefault(dbItem != null ? dbItem.get("food_interactions") : null,
                commonItem != null ? commonItem.defaultFoodInfo() : "Confirm before/after food timing with your prescription.");
        String sideEffects = orDefault(dbItem != null ? dbItem.get("common_side_effects") : null,
                commonItem != null ? commonItem.defaultSideEffects() : "Refer to the package insert or consult your pharmacist for side effects.");
        String precautions = orDefault(dbItem != null ? dbItem.get("important_precautions") : null,
                commonItem != null ? commonItem.defaultPrecautions() : "Verify dosage, expiry date, and doctor instructions before taking.");

        List<Map<String, Object>> possibleMatches = new ArrayList<>();
        if (dbItem != null) {
            Map<String, Object> pm = new LinkedHashMap<>();
            pm.put("medicine_info_id", dbItem.get("id"));
            pm.put("medicine_name", dbItem.get("medicine_name"));
            pm.put("generic_name", dbItem.get("generic_name"));
            pm.put("brand_examples", dbItem.get("brand_examples"));
            pm.put("standard_strengths", dbItem.get("standard_strengths"));
            pm.put("verification_status", "Possible Match – Manual Verification Required");
            possibleMatches.add(pm);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("isValid", true);
        out.put("ocrRawText", rawText);
        out.put("ocrConfidence", ocr.confidence());
        out.put("medicineInfoId", dbItem != null ? dbItem.get("id") : null);
        out.put("extracted", buildMedicineExtractedMap(enriched, uses, foodInfo, sideEffects, precautions));
        out.put("possibleMatches", possibleMatches);
        out.put("safetyNotice", "Important: Always verify the printed medicine name, strength, and expiry date on the physical package before saving directly to your schedule.");
        return out;
    }

    private Map<String, Object> buildMedicineExtractedMap(
            Map<String, Object> enriched, String uses, String foodInfo, String sideEffects, String precautions) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("medicineName", enriched.get("medicine_name"));
        map.put("brand", enriched.get("brand"));
        map.put("strength", enriched.get("strength"));
        map.put("dosage", enriched.get("dosage"));
        map.put("frequency", enriched.get("frequency"));
        map.put("foodInstruction", enriched.get("food_instruction"));
        map.put("morningTiming", enriched.get("morning_timing"));
        map.put("afternoonTiming", enriched.get("afternoon_timing"));
        map.put("nightTiming", enriched.get("night_timing"));
        map.put("durationDays", enriched.get("duration_days"));
        map.put("startDate", enriched.get("start_date"));
        map.put("endDate", enriched.get("end_date"));
        map.put("doctorInstructions", enriched.get("doctor_instructions"));
        map.put("uncertainFields", enriched.get("uncertain_fields"));
        map.put("uses", uses);
        map.put("foodInfo", foodInfo);
        map.put("commonSideEffects", sideEffects);
        map.put("importantPrecautions", precautions);
        return map;
    }

    private Map<String, Object> invalidResult(String error, String rawText, int confidence) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("isValid", false);
        out.put("error", error);
        out.put("ocrRawText", rawText);
        out.put("ocrConfidence", confidence);
        return out;
    }

    private String strOrEmpty(Object val) {
        return val == null ? "" : String.valueOf(val).trim();
    }

    private boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    private String orDefault(Object primary, String fallback) {
        if (primary != null && !String.valueOf(primary).isBlank()) return String.valueOf(primary);
        return fallback;
    }
}
