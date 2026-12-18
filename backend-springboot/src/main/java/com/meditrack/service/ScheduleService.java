package com.meditrack.service;

import com.meditrack.entity.MedicationSchedule;
import com.meditrack.util.DateTimeUtils;
import com.meditrack.util.JdbcRowHelper;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ScheduleService {

    public record SlotTime(String slot, String time) {}

    private final JdbcTemplate jdbc;

    public ScheduleService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<SlotTime> extractScheduleSlots(Map<String, Object> sched) {
        List<SlotTime> slots = new ArrayList<>();
        String m = sched.get("morning_timing") != null ? String.valueOf(sched.get("morning_timing")) : null;
        String a = sched.get("afternoon_timing") != null ? String.valueOf(sched.get("afternoon_timing")) : null;
        String n = sched.get("night_timing") != null ? String.valueOf(sched.get("night_timing")) : null;
        if (m != null && !m.isBlank()) slots.add(new SlotTime("morning", normalizeStrTime(m)));
        if (a != null && !a.isBlank()) slots.add(new SlotTime("afternoon", normalizeStrTime(a)));
        if (n != null && !n.isBlank()) slots.add(new SlotTime("night", normalizeStrTime(n)));
        if (slots.isEmpty()) slots.add(new SlotTime("morning", "09:00:00"));
        return slots;
    }

    private String normalizeStrTime(String t) {
        LocalTime lt = DateTimeUtils.normalizeTime(t);
        return lt != null ? DateTimeUtils.formatTimeHHMMSS(lt) : "09:00:00";
    }

    private String getMealContextForFoodInstruction(String foodInstruction, String slot) {
        if ("Anytime".equalsIgnoreCase(foodInstruction)) return "none";
        if ("morning".equals(slot)) return "breakfast";
        if ("afternoon".equals(slot)) return "lunch";
        if ("night".equals(slot)) return "dinner";
        return "none";
    }

    @Transactional
    public void syncDailyDosesAndReminders(Integer patientId, LocalDate targetDate) {
        String dateStr = targetDate.toString();
        List<Map<String, Object>> schedules = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                """
                SELECT * FROM medication_schedules
                WHERE patient_id = ? AND is_active = 1
                  AND start_date <= ?
                  AND (end_date IS NULL OR end_date >= ?)
                """,
                patientId, dateStr, dateStr));

        for (Map<String, Object> sched : schedules) {
            Integer schedId = ((Number) sched.get("id")).intValue();
            String medName = sched.get("medicine_name") != null ? String.valueOf(sched.get("medicine_name")) : "";
            String strength = sched.get("strength") != null ? String.valueOf(sched.get("strength")) : "";
            String dosage = sched.get("dosage") != null ? String.valueOf(sched.get("dosage")) : "";
            String foodInst = sched.get("food_instruction") != null ? String.valueOf(sched.get("food_instruction")) : "After Food";

            for (SlotTime st : extractScheduleSlots(sched)) {
                jdbc.update(
                        """
                        INSERT IGNORE INTO medication_logs (patient_id, schedule_id, log_date, dose_slot, scheduled_time, status)
                        VALUES (?, ?, ?, ?, ?, 'Pending')
                        """,
                        patientId, schedId, dateStr, st.slot(), st.time());

                List<Map<String, Object>> existingRem = jdbc.queryForList(
                        """
                        SELECT id FROM reminders
                        WHERE patient_id = ? AND schedule_id = ? AND reminder_date = ? AND reminder_time = ?
                        LIMIT 1
                        """,
                        patientId, schedId, dateStr, st.time());

                if (existingRem.isEmpty()) {
                    String medLabel = strength.isBlank() ? medName : (medName + " " + strength).trim();
                    String slotTitle = Character.toUpperCase(st.slot().charAt(0)) + st.slot().substring(1);
                    jdbc.update(
                            """
                            INSERT INTO reminders (patient_id, schedule_id, title, medicine_name, dosage, reminder_date, reminder_time, meal_context, status, sound_enabled)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Scheduled', 1)
                            """,
                            patientId,
                            schedId,
                            slotTitle + " Medication Reminder",
                            medLabel,
                            dosage,
                            dateStr,
                            st.time(),
                            getMealContextForFoodInstruction(foodInst, st.slot()));
                }
            }
        }
    }

    public Map<String, Object> getDailyDoses(Integer patientId, LocalDate targetDate) {
        syncDailyDosesAndReminders(patientId, targetDate);
        String dateStr = targetDate.toString();

        List<Map<String, Object>> doses = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                """
                SELECT ml.id, ml.schedule_id, ml.log_date, ml.dose_slot, ml.scheduled_time, ml.status,
                       ml.snooze_until, ml.taken_at, ml.skipped_at, ml.notes,
                       ms.medicine_name, ms.brand, ms.strength, ms.dosage, ms.frequency,
                       ms.food_instruction, ms.doctor_instructions, ms.medicine_info_id,
                       COALESCE(ms.image_url, mi.image_url) AS image_url
                FROM medication_logs ml
                INNER JOIN medication_schedules ms ON ms.id = ml.schedule_id
                LEFT JOIN medicine_information mi ON mi.id = ms.medicine_info_id
                WHERE ml.patient_id = ? AND ml.log_date = ? AND ms.is_active = 1
                ORDER BY ml.scheduled_time ASC, ml.id ASC
                """,
                patientId, dateStr));

        int taken = 0;
        int pending = 0;
        int missed = 0;
        int skipped = 0;
        for (Map<String, Object> d : doses) {
            String status = String.valueOf(d.get("status"));
            if ("Taken".equals(status)) taken++;
            else if ("Pending".equals(status) || "Snoozed".equals(status)) pending++;
            else if ("Missed".equals(status)) missed++;
            else if ("Skipped".equals(status)) skipped++;
        }

        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("scheduledDoses", doses.size());
        summary.put("takenDoses", taken);
        summary.put("pendingDoses", pending);
        summary.put("missedDoses", missed);
        summary.put("skippedDoses", skipped);
        summary.put("missedOrSkippedDoses", missed + skipped);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("doses", doses);
        out.put("summary", summary);
        return out;
    }

    @Transactional
    public void rebuildFutureRemindersForSchedule(MedicationSchedule schedule) {
        LocalDate today = DateTimeUtils.todayIST();
        String todayStr = today.toString();
        jdbc.update("DELETE FROM medication_logs WHERE schedule_id = ? AND log_date >= ? AND status IN ('Pending', 'Snoozed')",
                schedule.getId(), todayStr);
        jdbc.update("DELETE FROM reminders WHERE schedule_id = ? AND reminder_date >= ? AND status IN ('Scheduled', 'Snoozed')",
                schedule.getId(), todayStr);

        if (Boolean.TRUE.equals(schedule.getIsActive())
                && !schedule.getStartDate().isAfter(today)
                && (schedule.getEndDate() == null || !schedule.getEndDate().isBefore(today))) {
            syncDailyDosesAndReminders(schedule.getPatient().getId(), today);
        }
    }
}
