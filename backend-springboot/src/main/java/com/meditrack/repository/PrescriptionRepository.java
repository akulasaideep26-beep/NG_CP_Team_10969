package com.meditrack.repository;

import com.meditrack.entity.Prescription;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PrescriptionRepository extends JpaRepository<Prescription, Integer> {
    List<Prescription> findByPatientIdOrderByCreatedAtDesc(Integer patientId);
}
