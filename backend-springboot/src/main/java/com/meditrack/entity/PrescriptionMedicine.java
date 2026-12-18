package com.meditrack.entity;

import jakarta.persistence.*;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;

@Entity
@Table(name = "prescription_medicines")
public class PrescriptionMedicine {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "prescription_id", nullable = false)
    private Prescription prescription;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "patient_id", nullable = false)
    private PatientProfile patient;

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

    @Column(name = "uncertain_fields", length = 255)
    private String uncertainFields;

    @Column(name = "user_verified", nullable = false, columnDefinition = "TINYINT(1)")
    private Boolean userVerified = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    public Integer getId() { return id; }
    public void setId(Integer id) { this.id = id; }

    public Prescription getPrescription() { return prescription; }
    public void setPrescription(Prescription prescription) { this.prescription = prescription; }

    public PatientProfile getPatient() { return patient; }
    public void setPatient(PatientProfile patient) { this.patient = patient; }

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

    public String getUncertainFields() { return uncertainFields; }
    public void setUncertainFields(String uncertainFields) { this.uncertainFields = uncertainFields; }

    public Boolean getUserVerified() { return userVerified; }
    public void setUserVerified(Boolean userVerified) { this.userVerified = userVerified; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
