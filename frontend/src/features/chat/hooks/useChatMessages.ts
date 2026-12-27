import { useCallback, useEffect, useRef, useState } from "react";
import { getMessages, markConversationRead } from "../services/chat.service";
import websocketService from "../services/websocket.service";
import { mapMessage } from "../mappers/mapMessage";
import type { Message } from "../types/Message";

export type TypingUser = {
  userId: number;
  displayName: string;
};

type MessageReadEvent = {
  conversationId: number;
  userId: number;
  messageIds: string[];
  readAt: string;
};

type TypingEvent = {
  conversationId: number;
  userId: number;
  displayName: string;
  typing: boolean;
};

export const useChatMessages = (
  conversationId?: string,
  currentUserId?: number
) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  const typingTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  const appendMessage = useCallback((incoming: Message) => {
    setMessages((prev) => {
      if (incoming.id && prev.some((item) => item.id === incoming.id)) {
        return prev;
      }
      return [...prev, incoming];
    });
  }, []);

  const addOptimisticMessage = useCallback((tempMessage: Message) => {
    setMessages((prev) => [...prev, tempMessage]);
  }, []);

  const resolveOptimisticMessage = useCallback(
    (tempId: string, saved: Message) => {
      setMessages((prev) => {
        const alreadyHasSaved = prev.some((item) => item.id === saved.id);
        if (alreadyHasSaved) {
          return prev.filter((item) => item.id !== tempId);
        }
        return prev.map((item) => (item.id === tempId ? saved : item));
      });
    },
    []
  );

  const markOptimisticStatus = useCallback(
    (tempId: string, status: "sending" | "failed") => {
      setMessages((prev) =>
        prev.map((item) => (item.id === tempId ? { ...item, status } : item))
      );
    },
    []
  );

  useEffect(() => {
    typingTimersRef.current.forEach((timer) => clearTimeout(timer));
    typingTimersRef.current.clear();
    setTypingUsers([]);

    if (!conversationId) {
      setMessages([]);
      return;
    }

    let cancelled = false;
    setMessages([]);

    getMessages(conversationId)
      .then((data) => {
        if (cancelled) return;
        setMessages(data);
        if (currentUserId != null) {
          const hasUnreadIncoming = data.some(
            (m) =>
              Number(m.senderId) !== Number(currentUserId) &&
              !(m.seenByUserIds ?? []).some(
                (id) => Number(id) === Number(currentUserId)
              )
          );
          if (hasUnreadIncoming) {
            markConversationRead(Number(conversationId));
          }
        }
      })
      .catch((err) => {
        console.error("Failed to load messages:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [conversationId, currentUserId]);

  useEffect(() => {
    if (!conversationId) return;

    const unsubMessages = websocketService.subscribe(
      `/topic/conversations/${conversationId}`,
      (rawMessage) => {
        const mapped = mapMessage(rawMessage);
        appendMessage(mapped);

        if (
          currentUserId != null &&
          Number(mapped.senderId) !== Number(currentUserId)
        ) {
          markConversationRead(Number(conversationId));
        }
      }
    );

    const unsubReceipts = websocketService.subscribe(
      `/topic/conversations/${conversationId}/receipts`,
      (event: MessageReadEvent) => {
        if (!event?.messageIds?.length || event.userId == null) return;
        const readSet = new Set(event.messageIds);
        setMessages((prev) =>
          prev.map((m) => {
            if (!readSet.has(m.id)) return m;
            if (Number(m.senderId) === Number(event.userId)) return m;
            const existing = m.seenByUserIds ?? [];
            if (existing.some((id) => Number(id) === Number(event.userId))) {
              return m;
            }
            return {
              ...m,
              seenByUserIds: [...existing, event.userId],
            };
          })
        );
      }
    );

    const unsubTyping = websocketService.subscribe(
      `/topic/conversations/${conversationId}/typing`,
      (event: TypingEvent) => {
        if (!event || event.userId == null) return;
        if (
          currentUserId != null &&
          Number(event.userId) === Number(currentUserId)
        ) {
          return;
        }

        const existingTimer = typingTimersRef.current.get(event.userId);
        if (existingTimer) {
          clearTimeout(existingTimer);
          typingTimersRef.current.delete(event.userId);
        }

        if (!event.typing) {
          setTypingUsers((prev) =>
            prev.filter((u) => Number(u.userId) !== Number(event.userId))
          );
          return;
        }

        setTypingUsers((prev) => {
          const exists = prev.some(
            (u) => Number(u.userId) === Number(event.userId)
          );
          if (exists) return prev;
          return [
            ...prev,
            { userId: event.userId, displayName: event.displayName || "Ai đó" },
          ];
        });

        const timeout = setTimeout(() => {
          setTypingUsers((prev) =>
            prev.filter((u) => Number(u.userId) !== Number(event.userId))
          );
          typingTimersRef.current.delete(event.userId);
        }, 5000);
        typingTimersRef.current.set(event.userId, timeout);
      }
    );

    return () => {
      unsubMessages?.();
      unsubReceipts?.();
      unsubTyping?.();
      typingTimersRef.current.forEach((timer) => clearTimeout(timer));
      typingTimersRef.current.clear();
    };
  }, [conversationId, currentUserId, appendMessage]);

  return {
    messages,
    typingUsers,
    addOptimisticMessage,
    resolveOptimisticMessage,
    markOptimisticStatus,
  };
};