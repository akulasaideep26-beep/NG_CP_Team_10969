package com.meditrack.entity;

import jakarta.persistence.*;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;

@Entity
@Table(name = "medication_logs")
public class MedicationLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "patient_id", nullable = false)
    private PatientProfile patient;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "schedule_id", nullable = false)
    private MedicationSchedule schedule;

    @Column(name = "log_date", nullable = false)
    private LocalDate logDate;

    @Column(name = "dose_slot", nullable = false, columnDefinition = "ENUM('morning','afternoon','night','custom')")
    private String doseSlot;

    @Column(name = "scheduled_time", nullable = false)
    private LocalTime scheduledTime;

    @Column(name = "status", nullable = false, columnDefinition = "ENUM('Pending','Taken','Snoozed','Skipped','Missed')")
    private String status = "Pending";

    @Column(name = "snooze_until")
    private LocalDateTime snoozeUntil;

    @Column(name = "taken_at")
    private LocalDateTime takenAt;

    @Column(name = "skipped_at")
    private LocalDateTime skippedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "logged_by_user_id")
    private User loggedByUser;

    @Column(name = "notes", length = 255)
    private String notes;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @Column(name = "issue_reported", nullable = false, columnDefinition = "TINYINT(1)")
    private Boolean issueReported = false;

    @Column(name = "issue_note", length = 500)
    private String issueNote;

    public Integer getId() { return id; }
    public void setId(Integer id) { this.id = id; }

    public PatientProfile getPatient() { return patient; }
    public void setPatient(PatientProfile patient) { this.patient = patient; }

    public MedicationSchedule getSchedule() { return schedule; }
    public void setSchedule(MedicationSchedule schedule) { this.schedule = schedule; }

    public LocalDate getLogDate() { return logDate; }
    public void setLogDate(LocalDate logDate) { this.logDate = logDate; }

    public String getDoseSlot() { return doseSlot; }
    public void setDoseSlot(String doseSlot) { this.doseSlot = doseSlot; }

    public LocalTime getScheduledTime() { return scheduledTime; }
    public void setScheduledTime(LocalTime scheduledTime) { this.scheduledTime = scheduledTime; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public LocalDateTime getSnoozeUntil() { return snoozeUntil; }
    public void setSnoozeUntil(LocalDateTime snoozeUntil) { this.snoozeUntil = snoozeUntil; }

    public LocalDateTime getTakenAt() { return takenAt; }
    public void setTakenAt(LocalDateTime takenAt) { this.takenAt = takenAt; }

    public LocalDateTime getSkippedAt() { return skippedAt; }
    public void setSkippedAt(LocalDateTime skippedAt) { this.skippedAt = skippedAt; }

    public User getLoggedByUser() { return loggedByUser; }
    public void setLoggedByUser(User loggedByUser) { this.loggedByUser = loggedByUser; }

    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }

    public Boolean getIssueReported() { return issueReported; }
    public void setIssueReported(Boolean issueReported) { this.issueReported = issueReported; }

    public String getIssueNote() { return issueNote; }
    public void setIssueNote(String issueNote) { this.issueNote = issueNote; }
}
