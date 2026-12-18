package com.meditrack.repository;

import com.meditrack.entity.WaterIntake;
import java.time.LocalDate;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WaterIntakeRepository extends JpaRepository<WaterIntake, Integer> {
    Optional<WaterIntake> findByPatientIdAndIntakeDate(Integer patientId, LocalDate intakeDate);
}
