package com.meditrack.repository;

import com.meditrack.entity.MealCheckin;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MealCheckinRepository extends JpaRepository<MealCheckin, Integer> {
    List<MealCheckin> findByPatientIdAndCheckinDate(Integer patientId, LocalDate checkinDate);
    Optional<MealCheckin> findByPatientIdAndCheckinDateAndMealType(Integer patientId, LocalDate checkinDate, String mealType);
}
