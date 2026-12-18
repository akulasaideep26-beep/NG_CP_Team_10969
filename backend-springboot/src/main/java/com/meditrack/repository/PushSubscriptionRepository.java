package com.meditrack.repository;

import com.meditrack.entity.PushSubscription;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PushSubscriptionRepository extends JpaRepository<PushSubscription, Integer> {
    List<PushSubscription> findByUserId(Integer userId);
}
