package com.meditrack;

import static org.assertj.core.api.Assertions.assertThat;

import com.meditrack.repository.*;
import java.sql.Connection;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest
class MediTrackApplicationTests {

    @Autowired private DataSource dataSource;
    @Autowired private UserRepository userRepository;
    @Autowired private PasswordResetRepository passwordResetRepository;
    @Autowired private PatientProfileRepository patientProfileRepository;
    @Autowired private CaregiverProfileRepository caregiverProfileRepository;
    @Autowired private CaregiverPatientAccessRepository caregiverPatientAccessRepository;
    @Autowired private MedicineInformationRepository medicineInformationRepository;
    @Autowired private PrescriptionRepository prescriptionRepository;
    @Autowired private PrescriptionMedicineRepository prescriptionMedicineRepository;
    @Autowired private MedicationScheduleRepository medicationScheduleRepository;
    @Autowired private MedicationLogRepository medicationLogRepository;
    @Autowired private MealCheckinRepository mealCheckinRepository;
    @Autowired private WaterIntakeRepository waterIntakeRepository;
    @Autowired private ReminderRepository reminderRepository;
    @Autowired private NotificationRepository notificationRepository;
    @Autowired private PushSubscriptionRepository pushSubscriptionRepository;
    @Autowired private UserPreferenceRepository userPreferenceRepository;
    @Autowired private FoodSuggestionRepository foodSuggestionRepository;
    @Autowired private ExerciseSuggestionRepository exerciseSuggestionRepository;

    @Test
    void contextLoadsAndValidatesAll18EntitiesAgainstMysql() throws Exception {
        try (Connection conn = dataSource.getConnection()) {
            assertThat(conn.isValid(5)).isTrue();
            assertThat(conn.getCatalog()).isEqualTo("meditrack_care");
        }
        assertThat(userRepository.count()).isGreaterThanOrEqualTo(0);
        assertThat(passwordResetRepository.count()).isGreaterThanOrEqualTo(0);
        assertThat(patientProfileRepository.count()).isGreaterThanOrEqualTo(0);
        assertThat(caregiverProfileRepository.count()).isGreaterThanOrEqualTo(0);
        assertThat(caregiverPatientAccessRepository.count()).isGreaterThanOrEqualTo(0);
        assertThat(medicineInformationRepository.count()).isGreaterThanOrEqualTo(0);
        assertThat(prescriptionRepository.count()).isGreaterThanOrEqualTo(0);
        assertThat(prescriptionMedicineRepository.count()).isGreaterThanOrEqualTo(0);
        assertThat(medicationScheduleRepository.count()).isGreaterThanOrEqualTo(0);
        assertThat(medicationLogRepository.count()).isGreaterThanOrEqualTo(0);
        assertThat(mealCheckinRepository.count()).isGreaterThanOrEqualTo(0);
        assertThat(waterIntakeRepository.count()).isGreaterThanOrEqualTo(0);
        assertThat(reminderRepository.count()).isGreaterThanOrEqualTo(0);
        assertThat(notificationRepository.count()).isGreaterThanOrEqualTo(0);
        assertThat(pushSubscriptionRepository.count()).isGreaterThanOrEqualTo(0);
        assertThat(userPreferenceRepository.count()).isGreaterThanOrEqualTo(0);
        assertThat(foodSuggestionRepository.count()).isGreaterThanOrEqualTo(0);
        assertThat(exerciseSuggestionRepository.count()).isGreaterThanOrEqualTo(0);
    }
}
