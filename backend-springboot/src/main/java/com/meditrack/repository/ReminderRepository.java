package com.meditrack.repository;

import com.meditrack.entity.Reminder;
import java.time.LocalDate;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ReminderRepository extends JpaRepository<Reminder, Integer> {
    List<Reminder> findByPatientIdAndReminderDateOrderByReminderTimeAscIdAsc(Integer patientId, LocalDate reminderDate);
}
