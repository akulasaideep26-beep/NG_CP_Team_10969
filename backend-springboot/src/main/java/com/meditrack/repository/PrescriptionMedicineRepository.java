package com.meditrack.repository;

import com.meditrack.entity.PrescriptionMedicine;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PrescriptionMedicineRepository extends JpaRepository<PrescriptionMedicine, Integer> {
    List<PrescriptionMedicine> findByPrescriptionIdOrderByIdAsc(Integer prescriptionId);
}
