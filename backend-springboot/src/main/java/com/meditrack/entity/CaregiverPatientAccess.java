package com.meditrack.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "caregiver_patient_access")
public class CaregiverPatientAccess {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "caregiver_profile_id", nullable = false)
    private CaregiverProfile caregiverProfile;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "patient_id", nullable = false)
    private PatientProfile patient;

    @Column(name = "can_view_medications", nullable = false, columnDefinition = "TINYINT(1)")
    private Boolean canViewMedications = true;

    @Column(name = "can_view_dose_status", nullable = false, columnDefinition = "TINYINT(1)")
    private Boolean canViewDoseStatus = true;

    @Column(name = "can_view_meal_checkins", nullable = false, columnDefinition = "TINYINT(1)")
    private Boolean canViewMealCheckins = true;

    @Column(name = "can_view_reminders", nullable = false, columnDefinition = "TINYINT(1)")
    private Boolean canViewReminders = true;

    @Column(name = "can_manage_schedules", nullable = false, columnDefinition = "TINYINT(1)")
    private Boolean canManageSchedules = false;

    @Column(name = "access_status", nullable = false, columnDefinition = "ENUM('active','paused','revoked')")
    private String accessStatus = "active";

    @Column(name = "granted_at", nullable = false, updatable = false)
    private LocalDateTime grantedAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @Column(name = "can_view_activity", nullable = false, columnDefinition = "TINYINT(1)")
    private Boolean canViewActivity = true;

    @Column(name = "receive_missed_dose_alerts", nullable = false, columnDefinition = "TINYINT(1)")
    private Boolean receiveMissedDoseAlerts = true;

    @Column(name = "patient_consent_given", nullable = false, columnDefinition = "TINYINT(1)")
    private Boolean patientConsentGiven = true;

    @Column(name = "consent_updated_at")
    private LocalDateTime consentUpdatedAt;

    public Integer getId() { return id; }
    public void setId(Integer id) { this.id = id; }

    public CaregiverProfile getCaregiverProfile() { return caregiverProfile; }
    public void setCaregiverProfile(CaregiverProfile caregiverProfile) { this.caregiverProfile = caregiverProfile; }

    public PatientProfile getPatient() { return patient; }
    public void setPatient(PatientProfile patient) { this.patient = patient; }

    public Boolean getCanViewMedications() { return canViewMedications; }
    public void setCanViewMedications(Boolean canViewMedications) { this.canViewMedications = canViewMedications; }

    public Boolean getCanViewDoseStatus() { return canViewDoseStatus; }
    public void setCanViewDoseStatus(Boolean canViewDoseStatus) { this.canViewDoseStatus = canViewDoseStatus; }

    public Boolean getCanViewMealCheckins() { return canViewMealCheckins; }
    public void setCanViewMealCheckins(Boolean canViewMealCheckins) { this.canViewMealCheckins = canViewMealCheckins; }

    public Boolean getCanViewReminders() { return canViewReminders; }
    public void setCanViewReminders(Boolean canViewReminders) { this.canViewReminders = canViewReminders; }

    public Boolean getCanManageSchedules() { return canManageSchedules; }
    public void setCanManageSchedules(Boolean canManageSchedules) { this.canManageSchedules = canManageSchedules; }

    public String getAccessStatus() { return accessStatus; }
    public void setAccessStatus(String accessStatus) { this.accessStatus = accessStatus; }

    public LocalDateTime getGrantedAt() { return grantedAt; }
    public void setGrantedAt(LocalDateTime grantedAt) { this.grantedAt = grantedAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }

    public Boolean getCanViewActivity() { return canViewActivity; }
    public void setCanViewActivity(Boolean canViewActivity) { this.canViewActivity = canViewActivity; }

    public Boolean getReceiveMissedDoseAlerts() { return receiveMissedDoseAlerts; }
    public void setReceiveMissedDoseAlerts(Boolean receiveMissedDoseAlerts) { this.receiveMissedDoseAlerts = receiveMissedDoseAlerts; }

    public Boolean getPatientConsentGiven() { return patientConsentGiven; }
    public void setPatientConsentGiven(Boolean patientConsentGiven) { this.patientConsentGiven = patientConsentGiven; }

    public LocalDateTime getConsentUpdatedAt() { return consentUpdatedAt; }
    public void setConsentUpdatedAt(LocalDateTime consentUpdatedAt) { this.consentUpdatedAt = consentUpdatedAt; }
}
