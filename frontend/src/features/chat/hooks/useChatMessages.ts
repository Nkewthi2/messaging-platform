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

const PAGE_SIZE = 30;

export type MessageUpdateReason = "initial" | "append" | "prepend" | null;

export const useChatMessages = (
  conversationId?: string,
  currentUserId?: number
) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingInitial, setIsLoadingInitial] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [initialError, setInitialError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [lastUpdateReason, setLastUpdateReason] =
    useState<MessageUpdateReason>(null);

  const reloadInitial = useCallback(() => {
    setReloadTick((prev) => prev + 1);
  }, []);

  const nextCursorRef = useRef<string | null>(null);
  const loadingMoreRef = useRef(false);
  const activeConversationIdRef = useRef<string | undefined>(conversationId);
  const typingTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  activeConversationIdRef.current = conversationId;

  const appendMessage = useCallback((incoming: Message) => {
    setLastUpdateReason("append");
    setMessages((prev) => {
      if (incoming.id && prev.some((item) => item.id === incoming.id)) {
        return prev;
      }
      const optimisticIdx = prev.findIndex(
        (item) =>
          item.status === "sending" &&
          item.id.startsWith("temp-") &&
          Number(item.senderId) === Number(incoming.senderId) &&
          item.text === incoming.text
      );
      if (optimisticIdx !== -1) {
        const next = [...prev];
        next[optimisticIdx] = incoming;
        return next;
      }
      return [...prev, incoming];
    });
  }, []);

  const addOptimisticMessage = useCallback((tempMessage: Message) => {
    setLastUpdateReason("append");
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

  const loadOlderMessages = useCallback(async (): Promise<boolean> => {
    const targetConvId = activeConversationIdRef.current;
    if (
      !targetConvId ||
      !nextCursorRef.current ||
      loadingMoreRef.current
    ) {
      return false;
    }

    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    setLoadMoreError(null);

    try {
      const page = await getMessages(targetConvId, {
        before: nextCursorRef.current,
        limit: PAGE_SIZE,
      });

      if (activeConversationIdRef.current !== targetConvId) {
        return false;
      }

      nextCursorRef.current = page.nextCursor;
      setHasMore(page.hasMore);

      if (page.messages.length > 0) {
        setLastUpdateReason("prepend");
        setMessages((prev) => {
          const existingIds = new Set(prev.map((item) => item.id));
          const uniqueOlder = page.messages.filter(
            (item) => !existingIds.has(item.id)
          );
          if (uniqueOlder.length === 0) return prev;
          return [...uniqueOlder, ...prev];
        });
        return true;
      }

      return false;
    } catch (err) {
      console.error("Failed to load older messages:", err);
      if (activeConversationIdRef.current === targetConvId) {
        setLoadMoreError("load_more_failed");
      }
      return false;
    } finally {
      loadingMoreRef.current = false;
      if (activeConversationIdRef.current === targetConvId) {
        setIsLoadingMore(false);
      }
    }
  }, []);

  useEffect(() => {
    typingTimersRef.current.forEach((timer) => clearTimeout(timer));
    typingTimersRef.current.clear();
    setTypingUsers([]);
    nextCursorRef.current = null;
    loadingMoreRef.current = false;
    setHasMore(false);
    setIsLoadingMore(false);
    setInitialError(null);
    setLoadMoreError(null);
    setLastUpdateReason(null);

    if (!conversationId) {
      setMessages([]);
      setIsLoadingInitial(false);
      return;
    }

    let cancelled = false;
    setMessages([]);
    setIsLoadingInitial(true);

    getMessages(conversationId, { limit: PAGE_SIZE })
      .then((page) => {
        if (cancelled) return;
        setLastUpdateReason("initial");
        setMessages(page.messages);
        setHasMore(page.hasMore);
        nextCursorRef.current = page.nextCursor;
        setInitialError(null);
        setIsLoadingInitial(false);

        if (currentUserId != null) {
          const hasUnreadIncoming = page.messages.some(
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
        if (cancelled) return;
        setInitialError("load_failed");
        setIsLoadingInitial(false);
        console.error("Failed to load messages:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [conversationId, currentUserId, reloadTick]);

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
    hasMore,
    isLoadingInitial,
    isLoadingMore,
    initialError,
    loadMoreError,
    lastUpdateReason,
    reloadInitial,
    loadOlderMessages,
    addOptimisticMessage,
    resolveOptimisticMessage,
    markOptimisticStatus,
  };
};