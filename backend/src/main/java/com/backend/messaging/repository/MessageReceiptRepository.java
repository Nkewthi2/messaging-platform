package com.backend.messaging.repository;

import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import com.backend.messaging.model.MessageReceipt;
import com.backend.messaging.model.MessageReceiptId;

@Repository
public interface MessageReceiptRepository extends JpaRepository<MessageReceipt, MessageReceiptId> {
    List<MessageReceipt> findById_MessageIdIn(Collection<String> messageIds);

    List<MessageReceipt> findById_MessageIdInAndId_UserId(Collection<String> messageIds, Long userId);
}
