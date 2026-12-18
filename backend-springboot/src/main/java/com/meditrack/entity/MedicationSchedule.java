package com.meditrack.entity;

import jakarta.persistence.*;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;

@Entity
@Table(name = "medication_schedules")
public class MedicationSchedule {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "patient_id", nullable = false)
    private PatientProfile patient;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "prescription_medicine_id")
    private PrescriptionMedicine prescriptionMedicine;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "medicine_info_id")
    private MedicineInformation medicineInformation;

    @Column(name = "medicine_name", nullable = false, length = 150)
    private String medicineName;

    @Column(name = "brand", length = 150)
    private String brand;

    @Column(name = "strength", length = 80)
    private String strength;

    @Column(name = "dosage", nullable = false, length = 100)
    private String dosage;

    @Column(name = "frequency", nullable = false, length = 100)
    private String frequency;

    @Column(name = "recurrence_type", nullable = false, columnDefinition = "ENUM('once','daily','multiple_daily','custom')")
    private String recurrenceType = "daily";

    @Column(name = "custom_days", length = 64)
    private String customDays;

    @Column(name = "timezone", nullable = false, length = 64)
    private String timezone = "Asia/Kolkata";

    @Column(name = "morning_timing")
    private LocalTime morningTiming;

    @Column(name = "afternoon_timing")
    private LocalTime afternoonTiming;

    @Column(name = "night_timing")
    private LocalTime nightTiming;

    @Column(name = "food_instruction", nullable = false, columnDefinition = "ENUM('Before Food','After Food','With Food','Empty Stomach','Anytime')")
    private String foodInstruction = "After Food";

    @Column(name = "duration_days")
    private Integer durationDays;

    @Column(name = "start_date", nullable = false)
    private LocalDate startDate;

    @Column(name = "end_date")
    private LocalDate endDate;

    @Column(name = "doctor_instructions", columnDefinition = "TEXT")
    private String doctorInstructions;

    @Column(name = "image_url", length = 500)
    private String imageUrl;

    @Column(name = "is_active", nullable = false, columnDefinition = "TINYINT(1)")
    private Boolean isActive = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @Column(name = "verification_status", nullable = false, columnDefinition = "ENUM('unverified','patient_verified','pharmacist_approved')")
    private String verificationStatus = "patient_verified";

    @Column(name = "approved_by_user_id")
    private Integer approvedByUserId;

    @Column(name = "approved_by_name", length = 150)
    private String approvedByName;

    @Column(name = "approved_at")
    private LocalDateTime approvedAt;

    @Column(name = "pharmacist_notes", columnDefinition = "TEXT")
    private String pharmacistNotes;

    public Integer getId() { return id; }
    public void setId(Integer id) { this.id = id; }

    public PatientProfile getPatient() { return patient; }
    public void setPatient(PatientProfile patient) { this.patient = patient; }

    public PrescriptionMedicine getPrescriptionMedicine() { return prescriptionMedicine; }
    public void setPrescriptionMedicine(PrescriptionMedicine prescriptionMedicine) { this.prescriptionMedicine = prescriptionMedicine; }

    public MedicineInformation getMedicineInformation() { return medicineInformation; }
    public void setMedicineInformation(MedicineInformation medicineInformation) { this.medicineInformation = medicineInformation; }

    public String getMedicineName() { return medicineName; }
    public void setMedicineName(String medicineName) { this.medicineName = medicineName; }

    public String getBrand() { return brand; }
    public void setBrand(String brand) { this.brand = brand; }

    public String getStrength() { return strength; }
    public void setStrength(String strength) { this.strength = strength; }

    public String getDosage() { return dosage; }
    public void setDosage(String dosage) { this.dosage = dosage; }

    public String getFrequency() { return frequency; }
    public void setFrequency(String frequency) { this.frequency = frequency; }

    public String getRecurrenceType() { return recurrenceType; }
    public void setRecurrenceType(String recurrenceType) { this.recurrenceType = recurrenceType; }

    public String getCustomDays() { return customDays; }
    public void setCustomDays(String customDays) { this.customDays = customDays; }

    public String getTimezone() { return timezone; }
    public void setTimezone(String timezone) { this.timezone = timezone; }

    public LocalTime getMorningTiming() { return morningTiming; }
    public void setMorningTiming(LocalTime morningTiming) { this.morningTiming = morningTiming; }

    public LocalTime getAfternoonTiming() { return afternoonTiming; }
    public void setAfternoonTiming(LocalTime afternoonTiming) { this.afternoonTiming = afternoonTiming; }

    public LocalTime getNightTiming() { return nightTiming; }
    public void setNightTiming(LocalTime nightTiming) { this.nightTiming = nightTiming; }

    public String getFoodInstruction() { return foodInstruction; }
    public void setFoodInstruction(String foodInstruction) { this.foodInstruction = foodInstruction; }

    public Integer getDurationDays() { return durationDays; }
    public void setDurationDays(Integer durationDays) { this.durationDays = durationDays; }

    public LocalDate getStartDate() { return startDate; }
    public void setStartDate(LocalDate startDate) { this.startDate = startDate; }

    public LocalDate getEndDate() { return endDate; }
    public void setEndDate(LocalDate endDate) { this.endDate = endDate; }

    public String getDoctorInstructions() { return doctorInstructions; }
    public void setDoctorInstructions(String doctorInstructions) { this.doctorInstructions = doctorInstructions; }

    public String getImageUrl() { return imageUrl; }
    public void setImageUrl(String imageUrl) { this.imageUrl = imageUrl; }

    public Boolean getIsActive() { return isActive; }
    public void setIsActive(Boolean isActive) { this.isActive = isActive; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }

    public String getVerificationStatus() { return verificationStatus; }
    public void setVerificationStatus(String verificationStatus) { this.verificationStatus = verificationStatus; }

    public Integer getApprovedByUserId() { return approvedByUserId; }
    public void setApprovedByUserId(Integer approvedByUserId) { this.approvedByUserId = approvedByUserId; }

    public String getApprovedByName() { return approvedByName; }
    public void setApprovedByName(String approvedByName) { this.approvedByName = approvedByName; }

    public LocalDateTime getApprovedAt() { return approvedAt; }
    public void setApprovedAt(LocalDateTime approvedAt) { this.approvedAt = approvedAt; }

    public String getPharmacistNotes() { return pharmacistNotes; }
    public void setPharmacistNotes(String pharmacistNotes) { this.pharmacistNotes = pharmacistNotes; }
}
