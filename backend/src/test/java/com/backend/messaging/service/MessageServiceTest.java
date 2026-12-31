package com.backend.messaging.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Pageable;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.backend.messaging.dto.conversation.ConversationDto;
import com.backend.messaging.dto.message.MessageDto;
import com.backend.messaging.dto.message.MessagePageDto;
import com.backend.messaging.dto.message.MessageReactionEvent;
import com.backend.messaging.dto.message.MessageReadEvent;
import com.backend.messaging.dto.message.SendMessageRequest;
import com.backend.messaging.model.Conversation;
import com.backend.messaging.model.Message;
import com.backend.messaging.model.MessageBlock;
import com.backend.messaging.model.MessageBlockType;
import com.backend.messaging.model.MessageReceipt;
import com.backend.messaging.model.MessageReceiptId;
import com.backend.messaging.model.MessageType;
import com.backend.messaging.model.User;
import com.backend.messaging.repository.ConversationMemberRepository;
import com.backend.messaging.repository.ConversationRepository;
import com.backend.messaging.repository.MessageReceiptRepository;
import com.backend.messaging.repository.MessageRepository;
import com.backend.messaging.repository.UserRepository;

@ExtendWith(MockitoExtension.class)
class MessageServiceTest {

    @Mock
    private MessageRepository messageRepository;
    @Mock
    private ConversationRepository conversationRepository;
    @Mock
    private ConversationMemberRepository conversationMemberRepository;
    @Mock
    private MessageReceiptRepository messageReceiptRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private SimpMessagingTemplate messagingTemplate;

    @InjectMocks
    private MessageService messageService;

    @Test
    void create_success_savesMessageUpdatesConversationAndBroadcasts() {
        SendMessageRequest req = new SendMessageRequest();
        req.setBlocks(List.of(MessageBlock.builder().type(MessageBlockType.TEXT).text("hello").build()));

        Conversation conv = Conversation.builder().id(10L).type("PRIVATE").createdAt(LocalDateTime.now()).build();

        when(conversationMemberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(true);
        when(messageRepository.save(any(Message.class))).thenAnswer(inv -> {
            Message m = inv.getArgument(0);
            m.setId("msg-1");
            return m;
        });
        when(conversationRepository.findById(10L)).thenReturn(Optional.of(conv));
        when(conversationRepository.save(any(Conversation.class))).thenReturn(conv);
        when(conversationMemberRepository.findUserIdsByConversationId(10L)).thenReturn(List.of(1L, 2L));

        Message saved = messageService.create(10L, 1L, req);

        assertThat(saved.getId()).isEqualTo("msg-1");
        assertThat(conv.getLastMessageId()).isEqualTo("msg-1");
        verify(messagingTemplate).convertAndSend(eq("/topic/conversations/10"), any(MessageDto.class));
        verify(messagingTemplate).convertAndSend(eq("/topic/users/1/conversations"), any(ConversationDto.class));
        verify(messagingTemplate).convertAndSend(eq("/topic/users/2/conversations"), any(ConversationDto.class));
    }

    @Test
    @SuppressWarnings("unchecked")
    void create_runsMongoSaveBeforeTransactionAndWebSocketAfterTransaction() throws Exception {
        assertThat(MessageService.class
                .getMethod("create", Long.class, Long.class, SendMessageRequest.class)
                .isAnnotationPresent(jakarta.transaction.Transactional.class)).isFalse();

        TransactionTemplate txTemplate = mock(TransactionTemplate.class);
        when(txTemplate.execute(any())).thenAnswer(inv -> {
            TransactionCallback<Object> callback = inv.getArgument(0);
            return callback.doInTransaction(null);
        });
        messageService.transactionTemplate = txTemplate;

        SendMessageRequest req = new SendMessageRequest();
        req.setBlocks(List.of(MessageBlock.builder().type(MessageBlockType.TEXT).text("hello").build()));

        Conversation conv = Conversation.builder().id(10L).type("PRIVATE").createdAt(LocalDateTime.now()).build();

        when(conversationMemberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(true);
        when(messageRepository.save(any(Message.class))).thenAnswer(inv -> {
            Message m = inv.getArgument(0);
            m.setId("msg-2");
            return m;
        });
        when(conversationRepository.findById(10L)).thenReturn(Optional.of(conv));
        when(conversationRepository.save(any(Conversation.class))).thenReturn(conv);
        when(conversationMemberRepository.findUserIdsByConversationId(10L)).thenReturn(List.of(1L, 2L));

        messageService.create(10L, 1L, req);

        InOrder order = inOrder(messageRepository, txTemplate, messagingTemplate);
        order.verify(messageRepository).save(any(Message.class));
        order.verify(txTemplate).execute(any());
        order.verify(messagingTemplate).convertAndSend(eq("/topic/conversations/10"), any(MessageDto.class));
        order.verify(messagingTemplate).convertAndSend(eq("/topic/users/1/conversations"), any(ConversationDto.class));
        order.verify(messagingTemplate).convertAndSend(eq("/topic/users/2/conversations"), any(ConversationDto.class));
    }

    @Test
    void create_nonMember_throwsAccessDenied() {
        SendMessageRequest req = new SendMessageRequest();
        req.setBlocks(List.of(MessageBlock.builder().type(MessageBlockType.TEXT).text("hi").build()));
        when(conversationMemberRepository.existsByConversation_IdAndUser_Id(10L, 99L)).thenReturn(false);

        assertThatThrownBy(() -> messageService.create(10L, 99L, req))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void create_emptyBlocks_throwsIllegalArgument() {
        SendMessageRequest req = new SendMessageRequest();
        req.setBlocks(List.of());
        when(conversationMemberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(true);

        assertThatThrownBy(() -> messageService.create(10L, 1L, req))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void create_textTooLong_throwsBadRequest() {
        SendMessageRequest req = new SendMessageRequest();
        req.setBlocks(List.of(MessageBlock.builder()
                .type(MessageBlockType.TEXT)
                .text("a".repeat(MessageService.MAX_MESSAGE_TEXT_LENGTH + 1))
                .build()));
        when(conversationMemberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(true);

        assertThatThrownBy(() -> messageService.create(10L, 1L, req))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
    }

    @Test
    void getByConversation_firstPageWithMoreMessages_returnsAscOrderAndNextCursor() {
        Instant t1 = Instant.parse("2026-12-28T10:00:00Z");
        Instant t2 = Instant.parse("2026-12-28T10:01:00Z");
        Instant t3 = Instant.parse("2026-12-28T10:02:00Z");

        Message m3 = Message.builder().id("m3").conversationId(10L).senderId(1L).createdAt(t3).blocks(List.of()).build();
        Message m2 = Message.builder().id("m2").conversationId(10L).senderId(2L).createdAt(t2).blocks(List.of()).build();
        Message m1 = Message.builder().id("m1").conversationId(10L).senderId(1L).createdAt(t1).blocks(List.of()).build();

        MessageReceipt receipt = MessageReceipt.builder()
                .id(new MessageReceiptId("m3", 2L))
                .readAt(LocalDateTime.now())
                .build();

        when(conversationMemberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(true);
        // limit=2 -> fetches limit+1=3 messages DESC
        when(messageRepository.findByConversationIdOrderByCreatedAtDesc(eq(10L), any(Pageable.class)))
                .thenReturn(List.of(m3, m2, m1));
        when(messageReceiptRepository.findById_MessageIdIn(List.of("m2", "m3"))).thenReturn(List.of(receipt));

        MessagePageDto page = messageService.getByConversation(10L, 1L, null, 2);

        assertThat(page.isHasMore()).isTrue();
        assertThat(page.getNextCursor()).isEqualTo(t2);
        assertThat(page.getMessages()).extracting(MessageDto::getId).containsExactly("m2", "m3");
        assertThat(page.getMessages().get(1).getSeenByUserIds()).containsExactly(2L);
    }

    @Test
    void getByConversation_withBeforeCursorLastPage_hasMoreFalse() {
        Instant before = Instant.parse("2026-12-28T10:01:00Z");
        Instant t1 = Instant.parse("2026-12-28T10:00:00Z");
        Message m1 = Message.builder().id("m1").conversationId(10L).senderId(1L).createdAt(t1).blocks(List.of()).build();

        when(conversationMemberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(true);
        when(messageRepository.findByConversationIdAndCreatedAtBeforeOrderByCreatedAtDesc(
                eq(10L), eq(before), any(Pageable.class))).thenReturn(List.of(m1));
        when(messageReceiptRepository.findById_MessageIdIn(List.of("m1"))).thenReturn(List.of());

        MessagePageDto page = messageService.getByConversation(10L, 1L, before, 30);

        assertThat(page.isHasMore()).isFalse();
        assertThat(page.getNextCursor()).isNull();
        assertThat(page.getMessages()).extracting(MessageDto::getId).containsExactly("m1");
    }

    @Test
    void getByConversation_nonMember_throwsAccessDenied() {
        when(conversationMemberRepository.existsByConversation_IdAndUser_Id(10L, 5L)).thenReturn(false);

        assertThatThrownBy(() -> messageService.getByConversation(10L, 5L, null, 30))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void markConversationAsRead_unreadIncomingMessages_savesReceiptsAndBroadcasts() {
        User reader = User.builder().id(2L).username("bob").role("USER").build();
        Message incoming = Message.builder().id("m1").conversationId(10L).senderId(1L).createdAt(Instant.now()).build();

        when(conversationMemberRepository.existsByConversation_IdAndUser_Id(10L, 2L)).thenReturn(true);
        when(messageRepository.findByConversationIdOrderByCreatedAtAsc(10L)).thenReturn(List.of(incoming));
        when(messageReceiptRepository.findById_MessageIdInAndId_UserId(List.of("m1"), 2L)).thenReturn(List.of());
        when(userRepository.findById(2L)).thenReturn(Optional.of(reader));

        MessageReadEvent event = messageService.markConversationAsRead(10L, 2L);

        assertThat(event).isNotNull();
        assertThat(event.getMessageIds()).containsExactly("m1");
        assertThat(event.getUserId()).isEqualTo(2L);
        verify(conversationMemberRepository).updateLastReadAt(eq(10L), eq(2L), any(Instant.class));
        verify(messageReceiptRepository).saveAll(any());
        verify(messagingTemplate).convertAndSend(eq("/topic/conversations/10/receipts"), eq(event));
        verify(messagingTemplate).convertAndSend(eq("/topic/users/2/read"), eq(event));
    }

    @Test
    void markConversationAsRead_noIncomingMessages_returnsNull() {
        Message ownMessage = Message.builder().id("m1").conversationId(10L).senderId(2L).createdAt(Instant.now()).build();

        when(conversationMemberRepository.existsByConversation_IdAndUser_Id(10L, 2L)).thenReturn(true);
        when(messageRepository.findByConversationIdOrderByCreatedAtAsc(10L)).thenReturn(List.of(ownMessage));

        MessageReadEvent event = messageService.markConversationAsRead(10L, 2L);

        assertThat(event).isNull();
    }

    @Test
    void searchInConversation_success_returnsMatchingMessages() {
        Message m1 = Message.builder()
                .id("m2")
                .conversationId(10L)
                .senderId(2L)
                .createdAt(Instant.parse("2026-12-29T10:05:00Z"))
                .blocks(List.of(MessageBlock.builder().type(MessageBlockType.TEXT).text("Hẹn gặp ở cafe").build()))
                .build();

        when(conversationMemberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(true);
        when(messageRepository.searchByConversationIdsAndTextRegex(eq(List.of(10L)), any(), any(Pageable.class)))
                .thenReturn(List.of(m1));

        List<MessageDto> results = messageService.searchInConversation(10L, 1L, "cafe", 50);

        assertThat(results).hasSize(1);
        assertThat(results.get(0).getId()).isEqualTo("m2");
    }

    @Test
    void searchInConversation_blankQuery_returnsEmptyList() {
        when(conversationMemberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(true);

        assertThat(messageService.searchInConversation(10L, 1L, "   ", 50)).isEmpty();
    }

    @Test
    void searchInConversation_nonMember_throwsAccessDenied() {
        when(conversationMemberRepository.existsByConversation_IdAndUser_Id(10L, 99L)).thenReturn(false);

        assertThatThrownBy(() -> messageService.searchInConversation(10L, 99L, "cafe", 50))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void toggleReaction_addsAndRemovesReactionAndBroadcasts() {
        Message msg = Message.builder()
                .id("m1")
                .conversationId(10L)
                .senderId(1L)
                .createdAt(Instant.now())
                .build();

        when(conversationMemberRepository.existsByConversation_IdAndUser_Id(10L, 2L)).thenReturn(true);
        when(messageRepository.findById("m1")).thenReturn(Optional.of(msg));
        when(messageRepository.save(any(Message.class))).thenAnswer(inv -> inv.getArgument(0));

        MessageReactionEvent added = messageService.toggleReaction(10L, "m1", 2L, "👍");
        assertThat(added.getReactions()).containsOnlyKeys("👍");
        assertThat(added.getReactions().get("👍")).containsExactly(2L);
        verify(messagingTemplate).convertAndSend(eq("/topic/conversations/10/reactions"), eq(added));

        MessageReactionEvent replaced = messageService.toggleReaction(10L, "m1", 2L, "❤️");
        assertThat(replaced.getReactions()).containsOnlyKeys("❤️");
        assertThat(replaced.getReactions().get("❤️")).containsExactly(2L);

        MessageReactionEvent removed = messageService.toggleReaction(10L, "m1", 2L, "❤️");
        assertThat(removed.getReactions()).isEmpty();
    }

    @Test
    void toggleReaction_nonMember_throwsAccessDenied() {
        when(conversationMemberRepository.existsByConversation_IdAndUser_Id(10L, 99L)).thenReturn(false);

        assertThatThrownBy(() -> messageService.toggleReaction(10L, "m1", 99L, "👍"))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void resolveMessageType_classifiesTextImageTextImageAndGif() {
        assertThat(MessageType.resolveFromBlocks(List.of(
                MessageBlock.builder().type(MessageBlockType.TEXT).text("hello").build()
        ))).isEqualTo(MessageType.TEXT);

        assertThat(MessageType.resolveFromBlocks(List.of(
                MessageBlock.builder().type(MessageBlockType.IMAGE).url("https://cdn.example/a.webp").build()
        ))).isEqualTo(MessageType.IMAGE);

        assertThat(MessageType.resolveFromBlocks(List.of(
                MessageBlock.builder().type(MessageBlockType.IMAGE).url("https://cdn.example/a.webp").build(),
                MessageBlock.builder().type(MessageBlockType.TEXT).text("caption").build()
        ))).isEqualTo(MessageType.TEXT_IMAGE);

        assertThat(MessageType.resolveFromBlocks(List.of(
                MessageBlock.builder().type(MessageBlockType.GIF).url("https://media.giphy.com/x.gif").build()
        ))).isEqualTo(MessageType.GIF);
    }
}
