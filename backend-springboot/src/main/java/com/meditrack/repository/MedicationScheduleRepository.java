package com.meditrack.repository;

import com.meditrack.entity.MedicationSchedule;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MedicationScheduleRepository extends JpaRepository<MedicationSchedule, Integer> {
    List<MedicationSchedule> findByPatientIdAndIsActiveTrueOrderByCreatedAtDesc(Integer patientId);
}
