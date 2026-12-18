package com.meditrack.entity;

import jakarta.persistence.*;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Entity
@Table(name = "medicine_information")
public class MedicineInformation {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "medicine_name", nullable = false, length = 150)
    private String medicineName;

    @Column(name = "generic_name", nullable = false, length = 150)
    private String genericName;

    @Column(name = "brand_examples", length = 255)
    private String brandExamples;

    @Column(name = "standard_strengths", length = 150)
    private String standardStrengths;

    @Column(name = "medicine_category", nullable = false, length = 120)
    private String medicineCategory;

    @Column(name = "general_uses", nullable = false, columnDefinition = "TEXT")
    private String generalUses;

    @Column(name = "common_side_effects", nullable = false, columnDefinition = "TEXT")
    private String commonSideEffects;

    @Column(name = "important_precautions", nullable = false, columnDefinition = "TEXT")
    private String importantPrecautions;

    @Column(name = "food_interactions", nullable = false, columnDefinition = "TEXT")
    private String foodInteractions;

    @Column(name = "storage_instructions", nullable = false, columnDefinition = "TEXT")
    private String storageInstructions;

    @Column(name = "trusted_source", nullable = false, length = 255)
    private String trustedSource;

    @Column(name = "source_url", length = 500)
    private String sourceUrl;

    @Column(name = "image_url", length = 500)
    private String imageUrl;

    @Column(name = "is_verified", nullable = false, columnDefinition = "TINYINT(1)")
    private Boolean isVerified = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @Column(name = "last_reviewed_at")
    private LocalDate lastReviewedAt;

    public Integer getId() { return id; }
    public void setId(Integer id) { this.id = id; }

    public String getMedicineName() { return medicineName; }
    public void setMedicineName(String medicineName) { this.medicineName = medicineName; }

    public String getGenericName() { return genericName; }
    public void setGenericName(String genericName) { this.genericName = genericName; }

    public String getBrandExamples() { return brandExamples; }
    public void setBrandExamples(String brandExamples) { this.brandExamples = brandExamples; }

    public String getStandardStrengths() { return standardStrengths; }
    public void setStandardStrengths(String standardStrengths) { this.standardStrengths = standardStrengths; }

    public String getMedicineCategory() { return medicineCategory; }
    public void setMedicineCategory(String medicineCategory) { this.medicineCategory = medicineCategory; }

    public String getGeneralUses() { return generalUses; }
    public void setGeneralUses(String generalUses) { this.generalUses = generalUses; }

    public String getCommonSideEffects() { return commonSideEffects; }
    public void setCommonSideEffects(String commonSideEffects) { this.commonSideEffects = commonSideEffects; }

    public String getImportantPrecautions() { return importantPrecautions; }
    public void setImportantPrecautions(String importantPrecautions) { this.importantPrecautions = importantPrecautions; }

    public String getFoodInteractions() { return foodInteractions; }
    public void setFoodInteractions(String foodInteractions) { this.foodInteractions = foodInteractions; }

    public String getStorageInstructions() { return storageInstructions; }
    public void setStorageInstructions(String storageInstructions) { this.storageInstructions = storageInstructions; }

    public String getTrustedSource() { return trustedSource; }
    public void setTrustedSource(String trustedSource) { this.trustedSource = trustedSource; }

    public String getSourceUrl() { return sourceUrl; }
    public void setSourceUrl(String sourceUrl) { this.sourceUrl = sourceUrl; }

    public String getImageUrl() { return imageUrl; }
    public void setImageUrl(String imageUrl) { this.imageUrl = imageUrl; }

    public Boolean getIsVerified() { return isVerified; }
    public void setIsVerified(Boolean isVerified) { this.isVerified = isVerified; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }

    public LocalDate getLastReviewedAt() { return lastReviewedAt; }
    public void setLastReviewedAt(LocalDate lastReviewedAt) { this.lastReviewedAt = lastReviewedAt; }
}
