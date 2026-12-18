package com.meditrack.repository;

import com.meditrack.entity.PatientProfile;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PatientProfileRepository extends JpaRepository<PatientProfile, Integer> {
    Optional<PatientProfile> findByUserId(Integer userId);
}
