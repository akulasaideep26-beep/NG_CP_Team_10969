package com.meditrack.repository;

import com.meditrack.entity.CaregiverProfile;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CaregiverProfileRepository extends JpaRepository<CaregiverProfile, Integer> {
    List<CaregiverProfile> findByOwnerUserIdOrderByCreatedAtDesc(Integer ownerUserId);
    List<CaregiverProfile> findByCaregiverUserId(Integer caregiverUserId);
    List<CaregiverProfile> findByEmailIgnoreCaseAndCaregiverUserIsNull(String email);
}
