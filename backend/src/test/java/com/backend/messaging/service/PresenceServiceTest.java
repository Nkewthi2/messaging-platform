package com.backend.messaging.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.stream.LongStream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.SetOperations;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.messaging.simp.SimpMessagingTemplate;

import com.backend.messaging.dto.users.PresenceEvent;
import com.backend.messaging.repository.ConversationMemberRepository;
import com.backend.messaging.repository.UserRepository;

@ExtendWith(MockitoExtension.class)
class PresenceServiceTest {

    @Mock
    private StringRedisTemplate redisTemplate;
    @Mock
    private SetOperations<String, String> setOperations;
    @Mock
    private ValueOperations<String, String> valueOperations;
    @Mock
    private SimpMessagingTemplate messagingTemplate;
    @Mock
    private UserRepository userRepository;
    @Mock
    private ConversationMemberRepository conversationMemberRepository;

    @InjectMocks
    private PresenceService presenceService;

    @Test
    void getPresence_filtersOutStrangersAndReturnsOnlySharedPeersAndSelf() {
        when(conversationMemberRepository.findSharedPeerUserIds(1L, List.of(2L, 3L, 999L, 1L)))
                .thenReturn(List.of(2L));
        when(redisTemplate.opsForSet()).thenReturn(setOperations);
        when(setOperations.members("presence:online")).thenReturn(Set.of("2"));
        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
        when(valueOperations.multiGet(any())).thenReturn(List.of());
        when(userRepository.findAllById(any())).thenReturn(List.of());

        List<PresenceEvent> result = presenceService.getPresence(1L, List.of(2L, 3L, 999L, 1L));

        assertThat(result).extracting(PresenceEvent::getUserId).containsExactly(2L, 1L);
        assertThat(result.get(0).isOnline()).isTrue();
    }

    @Test
    @SuppressWarnings("unchecked")
    void getPresence_capsRequestedIdsAtMaxLimit() {
        List<Long> hugeList = LongStream.rangeClosed(1, 150).boxed().toList();
        when(conversationMemberRepository.findSharedPeerUserIds(eq(1L), any()))
                .thenReturn(List.of());

        List<PresenceEvent> result = presenceService.getPresence(1L, hugeList);

        ArgumentCaptor<Collection<Long>> captor = ArgumentCaptor.forClass(Collection.class);
        verify(conversationMemberRepository).findSharedPeerUserIds(eq(1L), captor.capture());
        assertThat(captor.getValue()).hasSize(PresenceService.MAX_PRESENCE_IDS);
        assertThat(result).extracting(PresenceEvent::getUserId).containsExactly(1L);
    }

    @Test
    void userConnected_broadcastsOnlyToSharedPeers() {
        when(redisTemplate.opsForSet()).thenReturn(setOperations);
        when(setOperations.add("presence:online", "1")).thenReturn(1L);
        when(conversationMemberRepository.findAllPeerUserIds(1L)).thenReturn(List.of(2L, 3L));

        presenceService.userConnected(1L, "sess-1");

        verify(messagingTemplate).convertAndSend(eq("/topic/users/2/presence"), any(PresenceEvent.class));
        verify(messagingTemplate).convertAndSend(eq("/topic/users/3/presence"), any(PresenceEvent.class));
        verify(messagingTemplate, never()).convertAndSend(eq("/topic/presence"), any(PresenceEvent.class));
    }
}
