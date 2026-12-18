package com.meditrack.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "exercise_suggestions")
public class ExerciseSuggestion {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "exercise_name", nullable = false, length = 150)
    private String exerciseName;

    @Column(name = "general_benefits", nullable = false, columnDefinition = "TEXT")
    private String generalBenefits;

    @Column(name = "simple_explanation", nullable = false, columnDefinition = "TEXT")
    private String simpleExplanation;

    @Column(name = "safety_precautions", nullable = false, columnDefinition = "TEXT")
    private String safetyPrecautions;

    @Column(name = "suitable_conditions", nullable = false, length = 255)
    private String suitableConditions;

    @Column(name = "mobility_compatibility", nullable = false, columnDefinition = "ENUM('all','low_mobility','seated_only','moderate_mobility')")
    private String mobilityCompatibility = "all";

    @Column(name = "requires_clinician_review_for", length = 255)
    private String requiresClinicianReviewFor;

    @Column(name = "trusted_source", nullable = false, length = 255)
    private String trustedSource;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    public Integer getId() { return id; }
    public void setId(Integer id) { this.id = id; }

    public String getExerciseName() { return exerciseName; }
    public void setExerciseName(String exerciseName) { this.exerciseName = exerciseName; }

    public String getGeneralBenefits() { return generalBenefits; }
    public void setGeneralBenefits(String generalBenefits) { this.generalBenefits = generalBenefits; }

    public String getSimpleExplanation() { return simpleExplanation; }
    public void setSimpleExplanation(String simpleExplanation) { this.simpleExplanation = simpleExplanation; }

    public String getSafetyPrecautions() { return safetyPrecautions; }
    public void setSafetyPrecautions(String safetyPrecautions) { this.safetyPrecautions = safetyPrecautions; }

    public String getSuitableConditions() { return suitableConditions; }
    public void setSuitableConditions(String suitableConditions) { this.suitableConditions = suitableConditions; }

    public String getMobilityCompatibility() { return mobilityCompatibility; }
    public void setMobilityCompatibility(String mobilityCompatibility) { this.mobilityCompatibility = mobilityCompatibility; }

    public String getRequiresClinicianReviewFor() { return requiresClinicianReviewFor; }
    public void setRequiresClinicianReviewFor(String requiresClinicianReviewFor) { this.requiresClinicianReviewFor = requiresClinicianReviewFor; }

    public String getTrustedSource() { return trustedSource; }
    public void setTrustedSource(String trustedSource) { this.trustedSource = trustedSource; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
