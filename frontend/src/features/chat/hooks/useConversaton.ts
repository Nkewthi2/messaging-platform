import { useCallback, useEffect, useRef, useState } from "react";
import { getConversations } from "../services/conversation.service";
import websocketService from "../services/websocket.service";
import { mapConversation } from "../mappers/mapConversation";
import { useChatStore } from "../chat.store";
import type { Conversation } from "../types/Conversation";
import type { ConversationReponse } from "../types/ConversationResponse";

export type ConversationTypingUser = {
  userId: number;
  displayName: string;
};

type UserTypingEvent = {
  conversationId: number;
  userId: number;
  displayName: string;
  typing: boolean;
};

export const useConversation = (
  currentUserId?: number | null,
  refreshKey = 0
) => {
  const conversations = useChatStore((s) => s.conversations);
  const conversationsLoaded = useChatStore((s) => s.conversationsLoaded);
  const storeUpsertConversation = useChatStore((s) => s.upsertConversation);

  const [isLoading, setIsLoading] = useState(!conversationsLoaded);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [typingByConversation, setTypingByConversation] = useState<
    Record<number, ConversationTypingUser[]>
  >({});
  const typingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  const reload = useCallback(() => {
    setReloadTick((prev) => prev + 1);
  }, []);

  const upsertConversation = useCallback(
    (incoming: Conversation) => {
      storeUpsertConversation(incoming);
    },
    [storeUpsertConversation]
  );

  useEffect(() => {
    if (currentUserId == null) {
      return;
    }

    const alreadyLoaded = useChatStore.getState().conversationsLoaded;
    if (alreadyLoaded && refreshKey === 0 && reloadTick === 0) {
      setIsLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    if (!alreadyLoaded) {
      setIsLoading(true);
    }
    setError(null);

    getConversations(currentUserId)
      .then((data) => {
        if (!cancelled) {
          useChatStore.getState().setConversations(data);
          setError(null);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          console.error("Failed to load conversations:", err);
          setError("load_failed");
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [currentUserId, refreshKey, reloadTick]);

  useEffect(() => {
    if (!currentUserId) return;

    const unsubscribeConversations = websocketService.subscribe(
      `/topic/users/${currentUserId}/conversations`,
      (payload: ConversationReponse) => {
        const mapped = mapConversation(payload, currentUserId);
        useChatStore
          .getState()
          .upsertConversationFromSocket(mapped, currentUserId);
      }
    );

    const unsubscribeRead = websocketService.subscribe(
      `/topic/users/${currentUserId}/read`,
      (event: {
        conversationId?: number;
        userId?: number;
        messageIds?: string[];
      }) => {
        if (event?.conversationId == null) return;
        if (
          event.userId == null ||
          Number(event.userId) === Number(currentUserId)
        ) {
          useChatStore.getState().clearUnreadCount(event.conversationId);
        } else if (event.messageIds?.length) {
          useChatStore
            .getState()
            .applyConversationReadReceipt(
              event.conversationId,
              event.userId,
              event.messageIds
            );
        }
      }
    );

    const unsubscribeTyping = websocketService.subscribe(
      `/topic/users/${currentUserId}/typing`,
      (event: UserTypingEvent) => {
        if (!event || event.conversationId == null || event.userId == null) {
          return;
        }
        if (Number(event.userId) === Number(currentUserId)) return;

        const key = `${event.conversationId}:${event.userId}`;
        const existingTimer = typingTimersRef.current.get(key);
        if (existingTimer) {
          clearTimeout(existingTimer);
          typingTimersRef.current.delete(key);
        }

        const removeTypingUser = () => {
          setTypingByConversation((prev) => {
            const list = prev[event.conversationId] ?? [];
            const nextList = list.filter(
              (u) => Number(u.userId) !== Number(event.userId)
            );
            if (nextList.length === 0) {
              const { [event.conversationId]: _, ...rest } = prev;
              return rest;
            }
            return { ...prev, [event.conversationId]: nextList };
          });
        };

        if (!event.typing) {
          removeTypingUser();
          return;
        }

        setTypingByConversation((prev) => {
          const list = prev[event.conversationId] ?? [];
          if (list.some((u) => Number(u.userId) === Number(event.userId))) {
            return prev;
          }
          return {
            ...prev,
            [event.conversationId]: [
              ...list,
              {
                userId: event.userId,
                displayName: event.displayName || "Ai đó",
              },
            ],
          };
        });

        const timer = setTimeout(() => {
          removeTypingUser();
          typingTimersRef.current.delete(key);
        }, 5000);
        typingTimersRef.current.set(key, timer);
      }
    );

    return () => {
      unsubscribeConversations?.();
      unsubscribeRead?.();
      unsubscribeTyping?.();
      typingTimersRef.current.forEach((timer) => clearTimeout(timer));
      typingTimersRef.current.clear();
    };
  }, [currentUserId]);

  return {
    conversations,
    typingByConversation,
    isLoading,
    error,
    reload,
    upsertConversation,
  };
};
