import { useCallback, useEffect, useRef, useState } from "react";
import { getMessages, markConversationRead } from "../services/chat.service";
import websocketService from "../services/websocket.service";
import { mapMessage } from "../mappers/mapMessage";
import { useChatStore } from "../chat.store";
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

type MessageReactionEvent = {
  conversationId: number;
  messageId: string;
  reactions: Record<string, number[]>;
};

type TypingEvent = {
  conversationId: number;
  userId: number;
  displayName: string;
  typing: boolean;
};

const PAGE_SIZE = 30;
const EMPTY_MESSAGES: Message[] = [];

export type MessageUpdateReason = "initial" | "append" | "prepend" | null;

const getLastPersistedMessageId = (messages: Message[]): string | null => {
  for (let i = messages.length - 1; i >= 0; i--) {
    const item = messages[i];
    if (item.id && !item.id.startsWith("temp-")) {
      return item.id;
    }
  }
  return null;
};

export const useChatMessages = (
  conversationId?: string,
  currentUserId?: number,
  expectedLastMessageId?: string | null
) => {
  const cachedEntry = useChatStore((s) =>
    conversationId ? s.messagesByConversationId[conversationId] : undefined
  );
  const [draftMessages, setDraftMessages] = useState<Message[]>([]);
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  const [isLoadingInitial, setIsLoadingInitial] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [initialError, setInitialError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [lastUpdate, setLastUpdate] = useState<{
    reason: MessageUpdateReason;
    seq: number;
  }>({ reason: null, seq: 0 });

  const markUpdateReason = useCallback((reason: MessageUpdateReason) => {
    setLastUpdate((prev) => ({
      reason,
      seq: reason ? prev.seq + 1 : prev.seq,
    }));
  }, []);

  const messages = conversationId
    ? cachedEntry?.messages ?? EMPTY_MESSAGES
    : draftMessages;
  const hasMore = conversationId ? cachedEntry?.hasMore ?? false : false;

  const reloadInitial = useCallback(() => {
    setReloadTick((prev) => prev + 1);
  }, []);

  const loadingMoreRef = useRef(false);
  const activeConversationIdRef = useRef<string | undefined>(conversationId);
  const typingTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  activeConversationIdRef.current = conversationId;

  const appendMessage = useCallback(
    (incoming: Message) => {
      markUpdateReason("append");
      if (conversationId) {
        useChatStore.getState().appendMessage(conversationId, incoming);
        return;
      }
      setDraftMessages((prev) => {
        if (incoming.id && prev.some((item) => item.id === incoming.id)) {
          return prev;
        }
        return [...prev, incoming];
      });
    },
    [conversationId, markUpdateReason]
  );

  const addOptimisticMessage = useCallback(
    (tempMessage: Message) => {
      markUpdateReason("append");
      if (conversationId) {
        useChatStore.getState().addOptimisticMessage(conversationId, tempMessage);
        return;
      }
      setDraftMessages((prev) => [...prev, tempMessage]);
    },
    [conversationId, markUpdateReason]
  );

  const resolveOptimisticMessage = useCallback(
    (tempId: string, saved: Message) => {
      if (conversationId) {
        useChatStore
          .getState()
          .resolveOptimisticMessage(conversationId, tempId, saved);
        return;
      }
      setDraftMessages((prev) => {
        const alreadyHasSaved = prev.some((item) => item.id === saved.id);
        if (alreadyHasSaved) {
          return prev.filter((item) => item.id !== tempId);
        }
        return prev.map((item) => (item.id === tempId ? saved : item));
      });
    },
    [conversationId]
  );

  const markOptimisticStatus = useCallback(
    (tempId: string, status: "sending" | "failed") => {
      if (conversationId) {
        useChatStore
          .getState()
          .markOptimisticStatus(conversationId, tempId, status);
        return;
      }
      setDraftMessages((prev) =>
        prev.map((item) => (item.id === tempId ? { ...item, status } : item))
      );
    },
    [conversationId]
  );

  const loadOlderMessages = useCallback(async (): Promise<boolean> => {
    const targetConvId = activeConversationIdRef.current;
    if (!targetConvId || loadingMoreRef.current) {
      return false;
    }

    const entry = useChatStore.getState().messagesByConversationId[targetConvId];
    const cursor = entry?.nextCursor;
    if (!cursor) {
      return false;
    }

    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    setLoadMoreError(null);

    try {
      const page = await getMessages(targetConvId, {
        before: cursor,
        limit: PAGE_SIZE,
      });

      if (activeConversationIdRef.current !== targetConvId) {
        return false;
      }

      const prepended = useChatStore
        .getState()
        .prependOlderMessages(targetConvId, page);
      if (prepended) {
        markUpdateReason("prepend");
      }
      return prepended;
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
    loadingMoreRef.current = false;
    setIsLoadingMore(false);
    setInitialError(null);
    setLoadMoreError(null);

    if (!conversationId) {
      setDraftMessages([]);
      setIsLoadingInitial(false);
      markUpdateReason(null);
      return;
    }

    const store = useChatStore.getState();
    const existing = store.messagesByConversationId[conversationId];

    const markUnreadIfNeeded = (list: Message[]) => {
      if (currentUserId == null) return;
      const hasUnreadIncoming = list.some(
        (m) =>
          Number(m.senderId) !== Number(currentUserId) &&
          !(m.seenByUserIds ?? []).some(
            (id) => Number(id) === Number(currentUserId)
          )
      );
      if (hasUnreadIncoming) {
        markConversationRead(Number(conversationId));
      }
    };

    if (existing && reloadTick === 0) {
      store.touchConversationCache(conversationId);
      setIsLoadingInitial(false);
      markUpdateReason("initial");
      markUnreadIfNeeded(existing.messages);

      const lastCachedId = getLastPersistedMessageId(existing.messages);
      const needsSync =
        Boolean(expectedLastMessageId) && expectedLastMessageId !== lastCachedId;

      if (!needsSync) {
        return;
      }

      // Stale-While-Revalidate: keep cached messages visible while silently syncing latest page
      let cancelled = false;
      getMessages(conversationId, { limit: PAGE_SIZE })
        .then((page) => {
          if (cancelled) return;
          const hadNew = useChatStore
            .getState()
            .mergeLatestMessages(conversationId, page);
          if (hadNew) {
            markUpdateReason("append");
          }
          markUnreadIfNeeded(page.messages);
        })
        .catch((err) => {
          if (!cancelled) {
            console.error("Background message sync failed:", err);
          }
        });

      return () => {
        cancelled = true;
      };
    }

    let cancelled = false;
    setIsLoadingInitial(true);
    markUpdateReason(null);

    getMessages(conversationId, { limit: PAGE_SIZE })
      .then((page) => {
        if (cancelled) return;
        useChatStore.getState().setConversationMessages(conversationId, page);
        markUpdateReason("initial");
        setInitialError(null);
        setIsLoadingInitial(false);
        markUnreadIfNeeded(page.messages);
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
  }, [conversationId, currentUserId, expectedLastMessageId, reloadTick]);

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
        useChatStore
          .getState()
          .applyReadReceipt(
            conversationId,
            event.userId,
            event.messageIds,
            event.readAt
          );
      }
    );

    const unsubReactions = websocketService.subscribe(
      `/topic/conversations/${conversationId}/reactions`,
      (event: MessageReactionEvent) => {
        if (!event?.messageId) return;
        useChatStore
          .getState()
          .applyMessageReaction(
            conversationId,
            event.messageId,
            event.reactions ?? {}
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
      unsubReactions?.();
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
    lastUpdateReason: lastUpdate.reason,
    lastUpdateSeq: lastUpdate.seq,
    reloadInitial,
    loadOlderMessages,
    addOptimisticMessage,
    resolveOptimisticMessage,
    markOptimisticStatus,
  };
};
