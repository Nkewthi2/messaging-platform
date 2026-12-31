package com.backend.messaging.repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import com.backend.messaging.model.ConversationMember;

@Repository
public interface ConversationMemberRepository extends JpaRepository<ConversationMember,Long>{
    boolean existsByConversation_IdAndUser_Id(Long conversationId, Long userId);

    Optional<ConversationMember> findByConversation_IdAndUser_Id(Long conversationId, Long userId);

    @Query("select cm.user.id from ConversationMember cm where cm.conversation.id = :conversationId")
    List<Long> findUserIdsByConversationId(@Param("conversationId") Long conversationId);

    @Modifying
    @Query("update ConversationMember cm set cm.lastReadAt = :lastReadAt where cm.conversation.id = :conversationId and cm.user.id = :userId")
    int updateLastReadAt(
            @Param("conversationId") Long conversationId,
            @Param("userId") Long userId,
            @Param("lastReadAt") Instant lastReadAt
    );
}
