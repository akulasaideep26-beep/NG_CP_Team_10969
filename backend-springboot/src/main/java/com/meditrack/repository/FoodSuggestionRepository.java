package com.meditrack.repository;

import com.meditrack.entity.FoodSuggestion;
import org.springframework.data.jpa.repository.JpaRepository;

public interface FoodSuggestionRepository extends JpaRepository<FoodSuggestion, Integer> {
}
