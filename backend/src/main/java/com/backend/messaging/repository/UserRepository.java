package com.backend.messaging.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import com.backend.messaging.model.User;

public interface UserRepository extends JpaRepository<User, Long> {
	Optional<User> findByUsername(String username);
	List<User> findTop20ByUsernameContainingIgnoreCaseAndIdNot(String username, Long id);
	List<User> findTop20ByIdNot(Long id);
}