package com.meditrack.repository;

import com.meditrack.entity.MedicationLog;
import java.time.LocalDate;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MedicationLogRepository extends JpaRepository<MedicationLog, Integer> {
    List<MedicationLog> findByPatientIdAndLogDateOrderByScheduledTimeAscIdAsc(Integer patientId, LocalDate logDate);
}
