package com.meditrack.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "user_preferences")
public class UserPreference {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    @Column(name = "theme", nullable = false, columnDefinition = "ENUM('soft-lavender','modern-clinical','mint-healthcare','dark-premium')")
    private String theme = "soft-lavender";

    @Column(name = "language", nullable = false, columnDefinition = "ENUM('en','te','hi','ta','kn','ml','mr','bn')")
    private String language = "en";

    @Column(name = "view_mode", nullable = false, columnDefinition = "ENUM('desktop','phone')")
    private String viewMode = "desktop";

    @Column(name = "sound_alerts_enabled", nullable = false, columnDefinition = "TINYINT(1)")
    private Boolean soundAlertsEnabled = true;

    @Column(name = "sound_tone", nullable = false, columnDefinition = "ENUM('gentle_chime','soft_bell','calm_pulse')")
    private String soundTone = "gentle_chime";

    @Column(name = "alarm_volume", nullable = false, columnDefinition = "TINYINT UNSIGNED")
    private Integer alarmVolume = 80;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "meal_times", columnDefinition = "JSON")
    private String mealTimes;

    @Column(name = "push_notifications_enabled", nullable = false, columnDefinition = "TINYINT(1)")
    private Boolean pushNotificationsEnabled = true;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    public Integer getId() { return id; }
    public void setId(Integer id) { this.id = id; }

    public User getUser() { return user; }
    public void setUser(User user) { this.user = user; }

    public String getTheme() { return theme; }
    public void setTheme(String theme) { this.theme = theme; }

    public String getLanguage() { return language; }
    public void setLanguage(String language) { this.language = language; }

    public String getViewMode() { return viewMode; }
    public void setViewMode(String viewMode) { this.viewMode = viewMode; }

    public Boolean getSoundAlertsEnabled() { return soundAlertsEnabled; }
    public void setSoundAlertsEnabled(Boolean soundAlertsEnabled) { this.soundAlertsEnabled = soundAlertsEnabled; }

    public String getSoundTone() { return soundTone; }
    public void setSoundTone(String soundTone) { this.soundTone = soundTone; }

    public Integer getAlarmVolume() { return alarmVolume; }
    public void setAlarmVolume(Integer alarmVolume) { this.alarmVolume = alarmVolume; }

    public String getMealTimes() { return mealTimes; }
    public void setMealTimes(String mealTimes) { this.mealTimes = mealTimes; }

    public Boolean getPushNotificationsEnabled() { return pushNotificationsEnabled; }
    public void setPushNotificationsEnabled(Boolean pushNotificationsEnabled) { this.pushNotificationsEnabled = pushNotificationsEnabled; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
