package com.meditrack.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "food_suggestions")
public class FoodSuggestion {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "food_name", nullable = false, length = 150)
    private String foodName;

    @Column(name = "why_suggested", nullable = false, columnDefinition = "TEXT")
    private String whySuggested;

    @Column(name = "general_benefits", nullable = false, columnDefinition = "TEXT")
    private String generalBenefits;

    @Column(name = "relevant_precautions", nullable = false, columnDefinition = "TEXT")
    private String relevantPrecautions;

    @Column(name = "suitable_conditions", nullable = false, length = 255)
    private String suitableConditions;

    @Column(name = "contraindicated_allergens", length = 255)
    private String contraindicatedAllergens;

    @Column(name = "medicine_interaction_tags", length = 255)
    private String medicineInteractionTags;

    @Column(name = "dietary_tags", length = 120)
    private String dietaryTags;

    @Column(name = "requires_clinician_review_for", length = 255)
    private String requiresClinicianReviewFor;

    @Column(name = "trusted_source", nullable = false, length = 255)
    private String trustedSource;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    public Integer getId() { return id; }
    public void setId(Integer id) { this.id = id; }

    public String getFoodName() { return foodName; }
    public void setFoodName(String foodName) { this.foodName = foodName; }

    public String getWhySuggested() { return whySuggested; }
    public void setWhySuggested(String whySuggested) { this.whySuggested = whySuggested; }

    public String getGeneralBenefits() { return generalBenefits; }
    public void setGeneralBenefits(String generalBenefits) { this.generalBenefits = generalBenefits; }

    public String getRelevantPrecautions() { return relevantPrecautions; }
    public void setRelevantPrecautions(String relevantPrecautions) { this.relevantPrecautions = relevantPrecautions; }

    public String getSuitableConditions() { return suitableConditions; }
    public void setSuitableConditions(String suitableConditions) { this.suitableConditions = suitableConditions; }

    public String getContraindicatedAllergens() { return contraindicatedAllergens; }
    public void setContraindicatedAllergens(String contraindicatedAllergens) { this.contraindicatedAllergens = contraindicatedAllergens; }

    public String getMedicineInteractionTags() { return medicineInteractionTags; }
    public void setMedicineInteractionTags(String medicineInteractionTags) { this.medicineInteractionTags = medicineInteractionTags; }

    public String getDietaryTags() { return dietaryTags; }
    public void setDietaryTags(String dietaryTags) { this.dietaryTags = dietaryTags; }

    public String getRequiresClinicianReviewFor() { return requiresClinicianReviewFor; }
    public void setRequiresClinicianReviewFor(String requiresClinicianReviewFor) { this.requiresClinicianReviewFor = requiresClinicianReviewFor; }

    public String getTrustedSource() { return trustedSource; }
    public void setTrustedSource(String trustedSource) { this.trustedSource = trustedSource; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
