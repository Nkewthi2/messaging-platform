package com.backend.messaging.repository;

import java.time.Instant;
import java.util.Collection;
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

    @Query("""
            select distinct cm2.user.id
            from ConversationMember cm1
            join ConversationMember cm2 on cm1.conversation.id = cm2.conversation.id
            where cm1.user.id = :currentUserId and cm2.user.id in :requestedIds
            """)
    List<Long> findSharedPeerUserIds(
            @Param("currentUserId") Long currentUserId,
            @Param("requestedIds") Collection<Long> requestedIds
    );

    @Query("""
            select distinct cm2.user.id
            from ConversationMember cm1
            join ConversationMember cm2 on cm1.conversation.id = cm2.conversation.id
            where cm1.user.id = :userId and cm2.user.id <> :userId
            """)
    List<Long> findAllPeerUserIds(@Param("userId") Long userId);
}
