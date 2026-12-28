import { useCallback, useEffect, useRef, useState } from "react";
import { getConversations } from "../services/conversation.service";
import websocketService from "../services/websocket.service";
import { mapConversation } from "../mappers/mapConversation";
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

const sortTimestamp = (c: Conversation): number => {
  const raw = c.lastMessageAt ?? c.createdAt;
  const ts = raw ? Date.parse(raw) : 0;
  return Number.isNaN(ts) ? 0 : ts;
};

const sortConversations = (list: Conversation[]): Conversation[] =>
  [...list].sort((a, b) => sortTimestamp(b) - sortTimestamp(a));

export const useConversation = (
  currentUserId?: number | null,
  refreshKey = 0
) => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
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

  const upsertConversation = useCallback((incoming: Conversation) => {
    setConversations((prev) => {
      const exists = prev.some((c) => c.id === incoming.id);
      const next = exists
        ? prev.map((c) => (c.id === incoming.id ? incoming : c))
        : [incoming, ...prev];
      return sortConversations(next);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    getConversations(currentUserId)
      .then((data) => {
        if (!cancelled) {
          setConversations(sortConversations(data));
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
        upsertConversation(mapped);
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
      unsubscribeTyping?.();
      typingTimersRef.current.forEach((timer) => clearTimeout(timer));
      typingTimersRef.current.clear();
    };
  }, [currentUserId, upsertConversation]);

  return {
    conversations,
    typingByConversation,
    isLoading,
    error,
    reload,
    upsertConversation,
  };
};