package com.meditrack.repository;

import com.meditrack.entity.CaregiverPatientAccess;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CaregiverPatientAccessRepository extends JpaRepository<CaregiverPatientAccess, Integer> {
    List<CaregiverPatientAccess> findByPatientId(Integer patientId);
    Optional<CaregiverPatientAccess> findByCaregiverProfileIdAndPatientId(Integer caregiverProfileId, Integer patientId);
    Optional<CaregiverPatientAccess> findFirstByCaregiverProfileId(Integer caregiverProfileId);

    @Query("""
           SELECT cpa FROM CaregiverPatientAccess cpa
           JOIN FETCH cpa.patient p
           JOIN FETCH cpa.caregiverProfile cp
           WHERE cp.caregiverUser.id = :caregiverUserId AND cpa.accessStatus = 'active'
           """)
    List<CaregiverPatientAccess> findActiveAccessForCaregiverUser(@Param("caregiverUserId") Integer caregiverUserId);

    @Query("""
           SELECT cpa FROM CaregiverPatientAccess cpa
           JOIN FETCH cpa.patient p
           JOIN FETCH cpa.caregiverProfile cp
           WHERE cp.caregiverUser.id = :caregiverUserId AND cpa.accessStatus <> 'revoked'
           ORDER BY p.fullName ASC
           """)
    List<CaregiverPatientAccess> findNonRevokedAccessForCaregiverUser(@Param("caregiverUserId") Integer caregiverUserId);
}
