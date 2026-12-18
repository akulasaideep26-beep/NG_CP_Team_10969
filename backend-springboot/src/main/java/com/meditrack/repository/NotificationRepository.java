package com.meditrack.repository;

import com.meditrack.entity.Notification;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface NotificationRepository extends JpaRepository<Notification, Integer> {
    List<Notification> findTop30ByUserIdOrPatientIdOrderByCreatedAtDesc(Integer userId, Integer patientId);
}
