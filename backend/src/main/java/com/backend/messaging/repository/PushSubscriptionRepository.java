package com.backend.messaging.repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import com.backend.messaging.model.PushSubscription;

@Repository
public interface PushSubscriptionRepository extends JpaRepository<PushSubscription, Long> {
    List<PushSubscription> findByUser_Id(Long userId);

    List<PushSubscription> findByUser_IdIn(Collection<Long> userIds);

    Optional<PushSubscription> findByEndpoint(String endpoint);

    void deleteByEndpointAndUser_Id(String endpoint, Long userId);

    void deleteByEndpoint(String endpoint);
}
