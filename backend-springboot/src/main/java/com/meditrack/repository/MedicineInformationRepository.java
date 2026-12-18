package com.meditrack.repository;

import com.meditrack.entity.MedicineInformation;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MedicineInformationRepository extends JpaRepository<MedicineInformation, Integer> {
    Optional<MedicineInformation> findFirstByMedicineNameIgnoreCaseOrGenericNameIgnoreCase(String medicineName, String genericName);
}
