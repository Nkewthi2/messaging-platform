package com.backend.messaging.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Slice;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.backend.messaging.model.User;

public interface UserRepository extends JpaRepository<User, Long> {
	Optional<User> findByUsername(String username);
	List<User> findTop20ByUsernameContainingIgnoreCaseAndIdNot(String username, Long id);
	List<User> findTop20ByIdNot(Long id);
	Slice<User> findByIdNotOrderByIdAsc(Long id, Pageable pageable);

	@Query("""
			SELECT u FROM User u
			WHERE u.id <> :excludeId
			  AND (
			      LOWER(u.username) LIKE LOWER(CONCAT('%', :q, '%'))
			      OR LOWER(COALESCE(u.displayName, '')) LIKE LOWER(CONCAT('%', :q, '%'))
			  )
			ORDER BY u.id ASC
			""")
	Slice<User> searchByUsernameOrDisplayName(
			@Param("q") String query,
			@Param("excludeId") Long excludeId,
			Pageable pageable
	);
}