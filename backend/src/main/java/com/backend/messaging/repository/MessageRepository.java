package com.backend.messaging.repository;

import java.time.Instant;
import java.util.Collection;
import java.util.List;

import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;

import com.backend.messaging.model.Message;

public interface MessageRepository extends MongoRepository<Message, String> {
    List<Message> findByConversationIdOrderByCreatedAtAsc(Long conversationId);

    List<Message> findByConversationIdOrderByCreatedAtDesc(Long conversationId, Pageable pageable);

    List<Message> findByConversationIdAndCreatedAtBeforeOrderByCreatedAtDesc(
            Long conversationId,
            Instant before,
            Pageable pageable
    );

    long countByConversationIdAndSenderIdNotAndCreatedAtAfter(
            Long conversationId,
            Long senderId,
            Instant after
    );

    long countByConversationIdAndSenderIdNot(
            Long conversationId,
            Long senderId
    );

    @Query(value = "{ 'conversationId': { $in: ?0 }, 'blocks.text': { $regex: ?1, $options: 'i' } }", sort = "{ 'createdAt': -1 }")
    List<Message> searchByConversationIdsAndTextRegex(
            Collection<Long> conversationIds,
            String regex,
            Pageable pageable
    );
}
