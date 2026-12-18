package com.meditrack.repository;

import com.meditrack.entity.PasswordReset;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PasswordResetRepository extends JpaRepository<PasswordReset, Integer> {
    Optional<PasswordReset> findTopByTokenHashOrderByIdDesc(String tokenHash);
}
