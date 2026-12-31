package com.backend.messaging.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.server.ResponseStatusException;

import com.backend.messaging.dto.conversation.ConversationDto;
import com.backend.messaging.dto.conversation.ConversationMessageSearchDto;
import com.backend.messaging.dto.conversation.CreateConversationRequest;
import com.backend.messaging.model.Conversation;
import com.backend.messaging.model.ConversationMember;
import com.backend.messaging.model.Message;
import com.backend.messaging.model.MessageBlock;
import com.backend.messaging.model.MessageBlockType;
import com.backend.messaging.model.User;
import com.backend.messaging.repository.ConversationMemberRepository;
import com.backend.messaging.repository.ConversationRepository;
import com.backend.messaging.repository.MessageRepository;
import com.backend.messaging.repository.UserRepository;

@ExtendWith(MockitoExtension.class)
class ConversationServiceTest {

    @Mock
    private ConversationRepository conversationRepository;
    @Mock
    private ConversationMemberRepository memberRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private MessageRepository messageRepository;
    @Mock
    private SimpMessagingTemplate messagingTemplate;

    @InjectMocks
    private ConversationService conversationService;

    private User alice;
    private User bob;
    private User charlie;

    @BeforeEach
    void setUp() {
        alice = User.builder().id(1L).username("alice").displayName("Alice").role("USER").build();
        bob = User.builder().id(2L).username("bob").displayName("Bob").role("USER").build();
        charlie = User.builder().id(3L).username("charlie").displayName("Charlie").role("USER").build();

        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(alice, null, alice.getAuthorities())
        );
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void create_privateConversation_success_setsPrivateKeyAndBroadcasts() {
        CreateConversationRequest req = new CreateConversationRequest();
        req.setType("PRIVATE");
        req.setMemberIds(List.of(2L));

        when(conversationRepository.findByPrivateKey("1:2")).thenReturn(Optional.empty());
        when(userRepository.findById(1L)).thenReturn(Optional.of(alice));
        when(userRepository.findById(2L)).thenReturn(Optional.of(bob));
        when(conversationRepository.save(any(Conversation.class))).thenAnswer(inv -> {
            Conversation c = inv.getArgument(0);
            c.setId(10L);
            return c;
        });
        when(memberRepository.save(any(ConversationMember.class))).thenAnswer(inv -> inv.getArgument(0));

        ConversationDto dto = conversationService.create(req);

        assertThat(dto.getId()).isEqualTo(10L);
        assertThat(dto.getType()).isEqualTo("PRIVATE");
        assertThat(dto.getMembers()).hasSize(2);
        verify(messagingTemplate).convertAndSend(eq("/topic/users/1/conversations"), any(ConversationDto.class));
        verify(messagingTemplate).convertAndSend(eq("/topic/users/2/conversations"), any(ConversationDto.class));
    }

    @Test
    void create_duplicatePrivateConversation_throwsConflict() {
        CreateConversationRequest req = new CreateConversationRequest();
        req.setType("PRIVATE");
        req.setMemberIds(List.of(2L));

        when(conversationRepository.findByPrivateKey("1:2")).thenReturn(Optional.of(Conversation.builder().id(99L).build()));

        assertThatThrownBy(() -> conversationService.create(req))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode()).isEqualTo(HttpStatus.CONFLICT));
    }

    @Test
    void create_privateWithMoreThanTwoMembers_throwsBadRequest() {
        CreateConversationRequest req = new CreateConversationRequest();
        req.setType("PRIVATE");
        req.setMemberIds(List.of(2L, 3L));

        assertThatThrownBy(() -> conversationService.create(req))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void create_groupWithDefaultName_joinsAllMemberDisplayNames() {
        CreateConversationRequest req = new CreateConversationRequest();
        req.setType("GROUP");
        req.setMemberIds(List.of(2L, 3L));

        when(userRepository.findById(1L)).thenReturn(Optional.of(alice));
        when(userRepository.findById(2L)).thenReturn(Optional.of(bob));
        when(userRepository.findById(3L)).thenReturn(Optional.of(charlie));
        when(conversationRepository.save(any(Conversation.class))).thenAnswer(inv -> {
            Conversation c = inv.getArgument(0);
            c.setId(20L);
            return c;
        });
        when(memberRepository.save(any(ConversationMember.class))).thenAnswer(inv -> inv.getArgument(0));

        ConversationDto dto = conversationService.create(req);

        assertThat(dto.getType()).isEqualTo("GROUP");
        assertThat(dto.getName()).isEqualTo("Alice, Bob, Charlie");
        assertThat(dto.getMembers()).hasSize(3);
    }

    @Test
    void create_groupWithCustomName_usesCustomName() {
        CreateConversationRequest req = new CreateConversationRequest();
        req.setType("GROUP");
        req.setName("  Team Backend  ");
        req.setMemberIds(List.of(2L, 3L));

        when(userRepository.findById(1L)).thenReturn(Optional.of(alice));
        when(userRepository.findById(2L)).thenReturn(Optional.of(bob));
        when(userRepository.findById(3L)).thenReturn(Optional.of(charlie));
        when(conversationRepository.save(any(Conversation.class))).thenAnswer(inv -> {
            Conversation c = inv.getArgument(0);
            c.setId(21L);
            return c;
        });
        when(memberRepository.save(any(ConversationMember.class))).thenAnswer(inv -> inv.getArgument(0));

        ConversationDto dto = conversationService.create(req);

        assertThat(dto.getName()).isEqualTo("Team Backend");
    }

    @Test
    void create_groupWithFewerThanThreeMembers_throwsBadRequest() {
        CreateConversationRequest req = new CreateConversationRequest();
        req.setType("GROUP");
        req.setMemberIds(List.of(2L));

        assertThatThrownBy(() -> conversationService.create(req))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void create_emptyMembers_throwsIllegalArgument() {
        CreateConversationRequest req = new CreateConversationRequest();
        req.setMemberIds(List.of(1L)); // only self

        assertThatThrownBy(() -> conversationService.create(req))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void rename_success_updatesNameAndBroadcastsToMembers() {
        Conversation conv = Conversation.builder()
                .id(10L)
                .type("GROUP")
                .name("Old Name")
                .createdAt(LocalDateTime.now())
                .build();

        when(memberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(true);
        when(conversationRepository.findById(10L)).thenReturn(Optional.of(conv));
        when(conversationRepository.save(any(Conversation.class))).thenAnswer(inv -> inv.getArgument(0));
        when(memberRepository.findUserIdsByConversationId(10L)).thenReturn(List.of(1L, 2L));

        ConversationDto dto = conversationService.rename(10L, "  New Group  ");

        assertThat(dto.getName()).isEqualTo("New Group");
        verify(messagingTemplate).convertAndSend(eq("/topic/users/1/conversations"), any(ConversationDto.class));
        verify(messagingTemplate).convertAndSend(eq("/topic/users/2/conversations"), any(ConversationDto.class));
    }

    @Test
    void rename_nonMember_throwsAccessDenied() {
        when(memberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(false);

        assertThatThrownBy(() -> conversationService.rename(10L, "Hacked"))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void rename_blankName_throwsBadRequest() {
        when(memberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(true);

        assertThatThrownBy(() -> conversationService.rename(10L, "   "))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void rename_invisibleName_throwsBadRequest() {
        when(memberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(true);

        assertThatThrownBy(() -> conversationService.rename(10L, "\u3164"))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void getAll_sortsByLatestMessageTimestampDescending() {
        Conversation older = Conversation.builder()
                .id(1L).type("PRIVATE").lastMessageId("m1")
                .createdAt(LocalDateTime.now().minusHours(2)).build();
        Conversation newer = Conversation.builder()
                .id(2L).type("PRIVATE").lastMessageId("m2")
                .createdAt(LocalDateTime.now().minusHours(3)).build();

        Message msg1 = Message.builder().id("m1").conversationId(1L).senderId(2L)
                .blocks(List.of(MessageBlock.builder().type(MessageBlockType.TEXT).text("old").build()))
                .createdAt(Instant.now().minusSeconds(120)).build();
        Message msg2 = Message.builder().id("m2").conversationId(2L).senderId(2L)
                .blocks(List.of(MessageBlock.builder().type(MessageBlockType.TEXT).text("new").build()))
                .createdAt(Instant.now().minusSeconds(10)).build();

        when(conversationRepository.findDistinctByMembers_User_Id(1L)).thenReturn(List.of(older, newer));
        when(messageRepository.findAllById(List.of("m1", "m2"))).thenReturn(List.of(msg1, msg2));

        List<ConversationDto> list = conversationService.getAll();

        assertThat(list).hasSize(2);
        assertThat(list.get(0).getId()).isEqualTo(2L);
        assertThat(list.get(0).getLastMessageText()).isEqualTo("new");
        assertThat(list.get(1).getId()).isEqualTo(1L);
    }

    @Test
    void getAll_computesUnreadCountBasedOnLastReadAtAndSender() {
        Instant readTime = Instant.parse("2026-12-30T10:00:00Z");

        Conversation unreadConv = Conversation.builder()
                .id(1L).type("PRIVATE").lastMessageId("m1")
                .createdAt(LocalDateTime.now().minusHours(2))
                .members(Set.of(
                        ConversationMember.builder().user(alice).lastReadAt(readTime).build(),
                        ConversationMember.builder().user(bob).build()
                ))
                .build();
        Conversation readConv = Conversation.builder()
                .id(2L).type("PRIVATE").lastMessageId("m2")
                .createdAt(LocalDateTime.now().minusHours(3))
                .members(Set.of(
                        ConversationMember.builder().user(alice).lastReadAt(readTime).build(),
                        ConversationMember.builder().user(charlie).build()
                ))
                .build();
        Conversation ownLastConv = Conversation.builder()
                .id(3L).type("PRIVATE").lastMessageId("m3")
                .createdAt(LocalDateTime.now().minusHours(4))
                .members(Set.of(
                        ConversationMember.builder().user(alice).lastReadAt(readTime.minusSeconds(60)).build(),
                        ConversationMember.builder().user(bob).build()
                ))
                .build();

        Message m1 = Message.builder().id("m1").conversationId(1L).senderId(2L)
                .blocks(List.of(MessageBlock.builder().type(MessageBlockType.TEXT).text("unread").build()))
                .createdAt(readTime.plusSeconds(30)).build();
        Message m2 = Message.builder().id("m2").conversationId(2L).senderId(3L)
                .blocks(List.of(MessageBlock.builder().type(MessageBlockType.TEXT).text("already read").build()))
                .createdAt(readTime.minusSeconds(10)).build();
        Message m3 = Message.builder().id("m3").conversationId(3L).senderId(1L)
                .blocks(List.of(MessageBlock.builder().type(MessageBlockType.TEXT).text("from me").build()))
                .createdAt(readTime.plusSeconds(60)).build();

        when(conversationRepository.findDistinctByMembers_User_Id(1L))
                .thenReturn(List.of(unreadConv, readConv, ownLastConv));
        when(messageRepository.findAllById(List.of("m1", "m2", "m3")))
                .thenReturn(List.of(m1, m2, m3));
        when(messageRepository.countByConversationIdAndSenderIdNotAndCreatedAtAfter(1L, 1L, readTime))
                .thenReturn(3L);

        List<ConversationDto> list = conversationService.getAll();

        ConversationDto dto1 = list.stream().filter(d -> d.getId().equals(1L)).findFirst().orElseThrow();
        ConversationDto dto2 = list.stream().filter(d -> d.getId().equals(2L)).findFirst().orElseThrow();
        ConversationDto dto3 = list.stream().filter(d -> d.getId().equals(3L)).findFirst().orElseThrow();

        assertThat(dto1.getUnreadCount()).isEqualTo(3);
        assertThat(dto1.getLastMessageSenderId()).isEqualTo(2L);
        assertThat(dto2.getUnreadCount()).isZero();
        assertThat(dto3.getUnreadCount()).isZero();
        assertThat(dto3.getLastMessageSenderId()).isEqualTo(1L);
    }

    @Test
    void searchByMessage_blankQuery_returnsEmptyList() {
        assertThat(conversationService.searchByMessage("   ")).isEmpty();
    }

    @Test
    void searchByMessage_groupsMatchesByConversationAndCountsOccurrences() {
        Conversation c1 = Conversation.builder().id(10L).type("PRIVATE").build();
        Conversation c2 = Conversation.builder().id(20L).type("GROUP").build();

        Instant t1 = Instant.parse("2026-12-29T10:00:00Z");
        Instant t2 = Instant.parse("2026-12-29T10:05:00Z");
        Instant t3 = Instant.parse("2026-12-29T09:00:00Z");

        Message mLatestC1 = Message.builder().id("m2").conversationId(10L).senderId(2L).createdAt(t2)
                .blocks(List.of(MessageBlock.builder().type(MessageBlockType.TEXT).text("Hẹn gặp ở cafe nhé").build()))
                .build();
        Message mOlderC1 = Message.builder().id("m1").conversationId(10L).senderId(1L).createdAt(t1)
                .blocks(List.of(MessageBlock.builder().type(MessageBlockType.TEXT).text("Đi cafe không?").build()))
                .build();
        Message mC2 = Message.builder().id("m3").conversationId(20L).senderId(3L).createdAt(t3)
                .blocks(List.of(MessageBlock.builder().type(MessageBlockType.TEXT).text("Cafe chiều nay").build()))
                .build();

        when(conversationRepository.findDistinctByMembers_User_Id(1L)).thenReturn(List.of(c1, c2));
        when(messageRepository.searchByConversationIdsAndTextRegex(eq(List.of(10L, 20L)), any(), any()))
                .thenReturn(List.of(mLatestC1, mOlderC1, mC2));

        List<ConversationMessageSearchDto> results = conversationService.searchByMessage("cafe");

        assertThat(results).hasSize(2);
        assertThat(results.get(0).getConversationId()).isEqualTo(10L);
        assertThat(results.get(0).getMatchedMessageId()).isEqualTo("m2");
        assertThat(results.get(0).getMatchedText()).isEqualTo("Hẹn gặp ở cafe nhé");
        assertThat(results.get(0).getMatchCount()).isEqualTo(2);
        assertThat(results.get(1).getConversationId()).isEqualTo(20L);
        assertThat(results.get(1).getMatchCount()).isEqualTo(1);
    }

    @Test
    void updateAvatar_success_updatesAvatarAndBroadcastsToMembers() {
        Conversation conv = Conversation.builder()
                .id(10L)
                .type("GROUP")
                .name("Team")
                .createdAt(LocalDateTime.now())
                .build();

        when(memberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(true);
        when(conversationRepository.findById(10L)).thenReturn(Optional.of(conv));
        when(conversationRepository.save(any(Conversation.class))).thenAnswer(inv -> inv.getArgument(0));
        when(memberRepository.findUserIdsByConversationId(10L)).thenReturn(List.of(1L, 2L));

        ConversationDto dto = conversationService.updateAvatar(10L, "  data:image/webp;base64,abc  ");

        assertThat(dto.getAvatar()).isEqualTo("data:image/webp;base64,abc");
        verify(messagingTemplate).convertAndSend(eq("/topic/users/1/conversations"), any(ConversationDto.class));
        verify(messagingTemplate).convertAndSend(eq("/topic/users/2/conversations"), any(ConversationDto.class));
    }

    @Test
    void updateAvatar_blankOrNull_clearsAvatar() {
        Conversation conv = Conversation.builder()
                .id(10L)
                .type("GROUP")
                .avatar("data:image/webp;base64,old")
                .createdAt(LocalDateTime.now())
                .build();

        when(memberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(true);
        when(conversationRepository.findById(10L)).thenReturn(Optional.of(conv));
        when(conversationRepository.save(any(Conversation.class))).thenAnswer(inv -> inv.getArgument(0));
        when(memberRepository.findUserIdsByConversationId(10L)).thenReturn(List.of(1L, 2L));

        ConversationDto dto = conversationService.updateAvatar(10L, "   ");

        assertThat(dto.getAvatar()).isNull();
    }

    @Test
    void updateAvatar_privateConversation_throwsBadRequest() {
        Conversation conv = Conversation.builder()
                .id(10L)
                .type("PRIVATE")
                .createdAt(LocalDateTime.now())
                .build();

        when(memberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(true);
        when(conversationRepository.findById(10L)).thenReturn(Optional.of(conv));

        assertThatThrownBy(() -> conversationService.updateAvatar(10L, "data:image/webp;base64,abc"))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void updateAvatar_nonMember_throwsAccessDenied() {
        when(memberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(false);

        assertThatThrownBy(() -> conversationService.updateAvatar(10L, "data:image/webp;base64,abc"))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void updateQuickEmoji_success_updatesEmojiAndBroadcastsToMembers() {
        Conversation conv = Conversation.builder()
                .id(10L)
                .type("PRIVATE")
                .createdAt(LocalDateTime.now())
                .build();

        when(memberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(true);
        when(conversationRepository.findById(10L)).thenReturn(Optional.of(conv));
        when(conversationRepository.save(any(Conversation.class))).thenAnswer(inv -> inv.getArgument(0));
        when(memberRepository.findUserIdsByConversationId(10L)).thenReturn(List.of(1L, 2L));

        ConversationDto dto = conversationService.updateQuickEmoji(10L, " ❤️ ");

        assertThat(dto.getQuickEmoji()).isEqualTo("❤️");
        verify(messagingTemplate).convertAndSend(eq("/topic/users/1/conversations"), any(ConversationDto.class));
        verify(messagingTemplate).convertAndSend(eq("/topic/users/2/conversations"), any(ConversationDto.class));
    }

    @Test
    void updateQuickEmoji_nonMember_throwsAccessDenied() {
        when(memberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(false);

        assertThatThrownBy(() -> conversationService.updateQuickEmoji(10L, "🔥"))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void updateMemberNickname_success_updatesAndBroadcasts() {
        Conversation conv = Conversation.builder()
                .id(10L)
                .type("PRIVATE")
                .createdAt(LocalDateTime.now())
                .build();
        ConversationMember bobMember = ConversationMember.builder()
                .id(new com.backend.messaging.model.ConversationMemberId(10L, 2L))
                .conversation(conv)
                .user(bob)
                .role("MEMBER")
                .build();
        conv.getMembers().add(bobMember);

        when(memberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(true);
        when(memberRepository.findByConversation_IdAndUser_Id(10L, 2L))
                .thenReturn(Optional.of(bobMember));
        when(memberRepository.save(any(ConversationMember.class))).thenAnswer(inv -> inv.getArgument(0));
        when(conversationRepository.findById(10L)).thenReturn(Optional.of(conv));
        when(memberRepository.findUserIdsByConversationId(10L)).thenReturn(List.of(1L, 2L));

        ConversationDto dto = conversationService.updateMemberNickname(10L, 2L, "  Bạn thân  ");

        assertThat(bobMember.getNickname()).isEqualTo("Bạn thân");
        assertThat(dto.getMembers()).hasSize(1);
        assertThat(dto.getMembers().get(0).getNickname()).isEqualTo("Bạn thân");
        verify(messagingTemplate).convertAndSend(eq("/topic/users/1/conversations"), any(ConversationDto.class));
        verify(messagingTemplate).convertAndSend(eq("/topic/users/2/conversations"), any(ConversationDto.class));
    }

    @Test
    void updateMemberNickname_invisibleChars_throwsBadRequest() {
        ConversationMember bobMember = ConversationMember.builder()
                .id(new com.backend.messaging.model.ConversationMemberId(10L, 2L))
                .user(bob)
                .build();

        when(memberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(true);
        when(memberRepository.findByConversation_IdAndUser_Id(10L, 2L))
                .thenReturn(Optional.of(bobMember));

        assertThatThrownBy(() -> conversationService.updateMemberNickname(10L, 2L, "\u3164"))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void updateMemberNickname_emptyString_clearsNickname() {
        Conversation conv = Conversation.builder()
                .id(10L)
                .type("PRIVATE")
                .createdAt(LocalDateTime.now())
                .build();
        ConversationMember bobMember = ConversationMember.builder()
                .id(new com.backend.messaging.model.ConversationMemberId(10L, 2L))
                .conversation(conv)
                .user(bob)
                .nickname("Old")
                .build();
        conv.getMembers().add(bobMember);

        when(memberRepository.existsByConversation_IdAndUser_Id(10L, 1L)).thenReturn(true);
        when(memberRepository.findByConversation_IdAndUser_Id(10L, 2L))
                .thenReturn(Optional.of(bobMember));
        when(memberRepository.save(any(ConversationMember.class))).thenAnswer(inv -> inv.getArgument(0));
        when(conversationRepository.findById(10L)).thenReturn(Optional.of(conv));
        when(memberRepository.findUserIdsByConversationId(10L)).thenReturn(List.of(1L, 2L));

        ConversationDto dto = conversationService.updateMemberNickname(10L, 2L, "");

        assertThat(bobMember.getNickname()).isNull();
        assertThat(dto.getMembers().get(0).getNickname()).isNull();
    }
}
