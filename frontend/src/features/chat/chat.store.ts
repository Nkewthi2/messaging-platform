import { create } from "zustand";
import type { Conversation } from "./types/Conversation";
import type { Message } from "./types/Message";

export type PresenceEntry = {
  online: boolean;
  lastSeen: string | null;
};

export type PresenceMap = Record<number, PresenceEntry>;

export type MessageCacheEntry = {
  messages: Message[];
  hasMore: boolean;
  nextCursor: string | null;
  lastAccessedAt: number;
  lastSyncedAt: number;
};

const MAX_CACHED_CONVERSATIONS = 20;

const sortTimestamp = (c: Conversation): number => {
  const raw = c.lastMessageAt ?? c.createdAt;
  const ts = raw ? Date.parse(raw) : 0;
  return Number.isNaN(ts) ? 0 : ts;
};

const sortConversations = (list: Conversation[]): Conversation[] =>
  [...list].sort((a, b) => sortTimestamp(b) - sortTimestamp(a));

const pruneLru = (
  map: Record<string, MessageCacheEntry>
): Record<string, MessageCacheEntry> => {
  const keys = Object.keys(map);
  if (keys.length <= MAX_CACHED_CONVERSATIONS) return map;

  keys.sort(
    (a, b) => (map[b]?.lastAccessedAt ?? 0) - (map[a]?.lastAccessedAt ?? 0)
  );
  const kept: Record<string, MessageCacheEntry> = {};
  for (const key of keys.slice(0, MAX_CACHED_CONVERSATIONS)) {
    kept[key] = map[key];
  }
  return kept;
};

type ChatStore = {
  currentUserId: number | null;
  currentUserLoaded: boolean;
  activeConversationId: number | null;
  conversations: Conversation[];
  conversationsLoaded: boolean;
  messagesByConversationId: Record<string, MessageCacheEntry>;
  presenceByUserId: PresenceMap;

  setCurrentUserId: (userId: number | null) => void;
  setActiveConversationId: (conversationId: number | null) => void;
  setConversations: (list: Conversation[]) => void;
  upsertConversation: (incoming: Conversation) => void;
  upsertConversationFromSocket: (
    incoming: Conversation,
    currentUserId?: number | null
  ) => void;
  clearUnreadCount: (conversationId: number) => void;
  applyConversationReadReceipt: (
    conversationId: number,
    readerUserId: number,
    messageIds: string[]
  ) => void;

  setConversationMessages: (
    conversationId: string,
    page: { messages: Message[]; hasMore: boolean; nextCursor: string | null }
  ) => void;
  mergeLatestMessages: (
    conversationId: string,
    latestPage: {
      messages: Message[];
      hasMore: boolean;
      nextCursor: string | null;
    }
  ) => boolean;
  prependOlderMessages: (
    conversationId: string,
    olderPage: {
      messages: Message[];
      hasMore: boolean;
      nextCursor: string | null;
    }
  ) => boolean;
  touchConversationCache: (conversationId: string) => void;

  appendMessage: (conversationId: string, incoming: Message) => void;
  addOptimisticMessage: (conversationId: string, tempMessage: Message) => void;
  resolveOptimisticMessage: (
    conversationId: string,
    tempId: string,
    saved: Message
  ) => void;
  markOptimisticStatus: (
    conversationId: string,
    tempId: string,
    status: "sending" | "failed"
  ) => void;
  applyReadReceipt: (
    conversationId: string,
    userId: number,
    messageIds: string[],
    readAt?: string
  ) => void;
  applyMessageReaction: (
    conversationId: string,
    messageId: string,
    reactions: Record<string, number[]>
  ) => void;
  toggleOptimisticReaction: (
    conversationId: string,
    messageId: string,
    userId: number,
    emoji: string
  ) => Record<string, number[]> | null;

  mergePresence: (
    entries: Array<{
      userId: number;
      online: boolean;
      lastSeen: string | null;
    }>
  ) => void;
  setPresenceSingle: (
    userId: number,
    online: boolean,
    lastSeen: string | null
  ) => void;

  clearCache: () => void;
};

export const useChatStore = create<ChatStore>((set, get) => ({
  currentUserId: null,
  currentUserLoaded: false,
  activeConversationId: null,
  conversations: [],
  conversationsLoaded: false,
  messagesByConversationId: {},
  presenceByUserId: {},

  setCurrentUserId: (userId) =>
    set({ currentUserId: userId, currentUserLoaded: true }),

  setActiveConversationId: (conversationId) =>
    set({ activeConversationId: conversationId }),

  setConversations: (list) =>
    set((state) => ({
      conversations: sortConversations(
        list.map((c) =>
          state.activeConversationId != null &&
          Number(c.id) === Number(state.activeConversationId)
            ? { ...c, unreadCount: 0 }
            : c
        )
      ),
      conversationsLoaded: true,
    })),

  upsertConversation: (incoming) =>
    set((state) => {
      const existing = state.conversations.find((c) => c.id === incoming.id);
      const isActive =
        state.activeConversationId != null &&
        Number(state.activeConversationId) === Number(incoming.id);
      const preservedUnread =
        isActive
          ? 0
          : existing &&
            incoming.lastMessageId === existing.lastMessageId &&
            incoming.unreadCount === 0
          ? existing.unreadCount
          : incoming.unreadCount;
      const merged: Conversation = {
        ...incoming,
        unreadCount: preservedUnread,
        lastMessageSeenByUserIds:
          existing &&
          incoming.lastMessageId === existing.lastMessageId &&
          (incoming.lastMessageSeenByUserIds?.length ?? 0) === 0
            ? existing.lastMessageSeenByUserIds ?? []
            : incoming.lastMessageSeenByUserIds ?? [],
      };
      const next = existing
        ? state.conversations.map((c) => (c.id === incoming.id ? merged : c))
        : [merged, ...state.conversations];
      return {
        conversations: sortConversations(next),
        conversationsLoaded: true,
      };
    }),

  upsertConversationFromSocket: (incoming, currentUserId) =>
    set((state) => {
      const existing = state.conversations.find((c) => c.id === incoming.id);
      const isActive =
        state.activeConversationId != null &&
        Number(state.activeConversationId) === Number(incoming.id);
      const hasNewMessage =
        Boolean(incoming.lastMessageId) &&
        incoming.lastMessageId !== existing?.lastMessageId;
      const isFromOther =
        incoming.lastMessageSenderId != null &&
        currentUserId != null &&
        Number(incoming.lastMessageSenderId) !== Number(currentUserId);

      let nextUnreadCount: number;
      if (isActive) {
        nextUnreadCount = 0;
      } else if (hasNewMessage && isFromOther) {
        nextUnreadCount = (existing?.unreadCount ?? 0) + 1;
      } else if (hasNewMessage && !isFromOther) {
        nextUnreadCount = 0;
      } else {
        nextUnreadCount = existing?.unreadCount ?? incoming.unreadCount ?? 0;
      }

      const merged: Conversation = {
        ...incoming,
        unreadCount: nextUnreadCount,
        lastMessageSeenByUserIds: hasNewMessage
          ? []
          : existing?.lastMessageSeenByUserIds ??
            incoming.lastMessageSeenByUserIds ??
            [],
      };
      const next = existing
        ? state.conversations.map((c) => (c.id === incoming.id ? merged : c))
        : [merged, ...state.conversations];
      return {
        conversations: sortConversations(next),
        conversationsLoaded: true,
      };
    }),

  clearUnreadCount: (conversationId) =>
    set((state) => {
      const target = state.conversations.find(
        (c) => Number(c.id) === Number(conversationId)
      );
      if (!target || target.unreadCount === 0) return state;
      return {
        conversations: state.conversations.map((c) =>
          Number(c.id) === Number(conversationId)
            ? { ...c, unreadCount: 0 }
            : c
        ),
      };
    }),

  applyConversationReadReceipt: (conversationId, readerUserId, messageIds) =>
    set((state) => {
      if (!messageIds || messageIds.length === 0) return state;
      const target = state.conversations.find(
        (c) => Number(c.id) === Number(conversationId)
      );
      if (!target || !target.lastMessageId) return state;
      if (!messageIds.includes(target.lastMessageId)) return state;
      if (
        target.lastMessageSenderId != null &&
        Number(target.lastMessageSenderId) === Number(readerUserId)
      ) {
        return state;
      }
      const existingReaders = target.lastMessageSeenByUserIds ?? [];
      if (existingReaders.some((id) => Number(id) === Number(readerUserId))) {
        return state;
      }
      return {
        conversations: state.conversations.map((c) =>
          Number(c.id) === Number(conversationId)
            ? {
                ...c,
                lastMessageSeenByUserIds: [...existingReaders, readerUserId],
              }
            : c
        ),
      };
    }),

  setConversationMessages: (conversationId, page) =>
    set((state) => {
      const now = Date.now();
      const nextMap = pruneLru({
        ...state.messagesByConversationId,
        [conversationId]: {
          messages: page.messages,
          hasMore: page.hasMore,
          nextCursor: page.nextCursor,
          lastAccessedAt: now,
          lastSyncedAt: now,
        },
      });
      return { messagesByConversationId: nextMap };
    }),

  mergeLatestMessages: (conversationId, latestPage) => {
    const existing = get().messagesByConversationId[conversationId];
    const now = Date.now();

    if (!existing) {
      get().setConversationMessages(conversationId, latestPage);
      return latestPage.messages.length > 0;
    }

    const latestById = new Map<string, Message>();
    for (const m of latestPage.messages) {
      latestById.set(m.id, m);
    }

    const existingIds = new Set(existing.messages.map((m) => m.id));
    const updatedExisting = existing.messages.map((m) => {
      const fresh = latestById.get(m.id);
      return fresh ? fresh : m;
    });
    const newTrailing = latestPage.messages.filter(
      (m) => !existingIds.has(m.id)
    );

    const hasNewMessages = newTrailing.length > 0;
    const merged = hasNewMessages
      ? [...updatedExisting, ...newTrailing]
      : updatedExisting;

    set((state) => ({
      messagesByConversationId: pruneLru({
        ...state.messagesByConversationId,
        [conversationId]: {
          messages: merged,
          hasMore: existing.messages.length > 0 ? existing.hasMore : latestPage.hasMore,
          nextCursor:
            existing.messages.length > 0
              ? existing.nextCursor
              : latestPage.nextCursor,
          lastAccessedAt: now,
          lastSyncedAt: now,
        },
      }),
    }));

    return hasNewMessages;
  },

  prependOlderMessages: (conversationId, olderPage) => {
    const existing = get().messagesByConversationId[conversationId];
    const now = Date.now();
    const prevMessages = existing?.messages ?? [];
    const existingIds = new Set(prevMessages.map((item) => item.id));
    const uniqueOlder = olderPage.messages.filter(
      (item) => !existingIds.has(item.id)
    );

    set((state) => ({
      messagesByConversationId: pruneLru({
        ...state.messagesByConversationId,
        [conversationId]: {
          messages:
            uniqueOlder.length > 0
              ? [...uniqueOlder, ...prevMessages]
              : prevMessages,
          hasMore: olderPage.hasMore,
          nextCursor: olderPage.nextCursor,
          lastAccessedAt: now,
          lastSyncedAt: existing?.lastSyncedAt ?? now,
        },
      }),
    }));

    return uniqueOlder.length > 0;
  },

  touchConversationCache: (conversationId) =>
    set((state) => {
      const existing = state.messagesByConversationId[conversationId];
      if (!existing) return state;
      return {
        messagesByConversationId: {
          ...state.messagesByConversationId,
          [conversationId]: {
            ...existing,
            lastAccessedAt: Date.now(),
          },
        },
      };
    }),

  appendMessage: (conversationId, incoming) =>
    set((state) => {
      const existing = state.messagesByConversationId[conversationId];
      const prev = existing?.messages ?? [];
      if (incoming.id && prev.some((item) => item.id === incoming.id)) {
        return state;
      }

      const optimisticIdx = prev.findIndex(
        (item) =>
          item.status === "sending" &&
          item.id.startsWith("temp-") &&
          Number(item.senderId) === Number(incoming.senderId) &&
          item.text === incoming.text &&
          (item.images?.length ?? 0) === (incoming.images?.length ?? 0)
      );

      let nextMessages: Message[];
      if (optimisticIdx !== -1) {
        nextMessages = [...prev];
        nextMessages[optimisticIdx] = incoming;
      } else {
        nextMessages = [...prev, incoming];
      }

      const now = Date.now();
      return {
        messagesByConversationId: pruneLru({
          ...state.messagesByConversationId,
          [conversationId]: {
            messages: nextMessages,
            hasMore: existing?.hasMore ?? false,
            nextCursor: existing?.nextCursor ?? null,
            lastAccessedAt: now,
            lastSyncedAt: now,
          },
        }),
      };
    }),

  addOptimisticMessage: (conversationId, tempMessage) =>
    set((state) => {
      const existing = state.messagesByConversationId[conversationId];
      const now = Date.now();
      return {
        messagesByConversationId: pruneLru({
          ...state.messagesByConversationId,
          [conversationId]: {
            messages: [...(existing?.messages ?? []), tempMessage],
            hasMore: existing?.hasMore ?? false,
            nextCursor: existing?.nextCursor ?? null,
            lastAccessedAt: now,
            lastSyncedAt: existing?.lastSyncedAt ?? now,
          },
        }),
      };
    }),

  resolveOptimisticMessage: (conversationId, tempId, saved) =>
    set((state) => {
      const existing = state.messagesByConversationId[conversationId];
      if (!existing) return state;
      const prev = existing.messages;
      const alreadyHasSaved = prev.some((item) => item.id === saved.id);
      const nextMessages = alreadyHasSaved
        ? prev.filter((item) => item.id !== tempId)
        : prev.map((item) => (item.id === tempId ? saved : item));

      return {
        messagesByConversationId: {
          ...state.messagesByConversationId,
          [conversationId]: {
            ...existing,
            messages: nextMessages,
            lastSyncedAt: Date.now(),
          },
        },
      };
    }),

  markOptimisticStatus: (conversationId, tempId, status) =>
    set((state) => {
      const existing = state.messagesByConversationId[conversationId];
      if (!existing) return state;
      return {
        messagesByConversationId: {
          ...state.messagesByConversationId,
          [conversationId]: {
            ...existing,
            messages: existing.messages.map((item) =>
              item.id === tempId ? { ...item, status } : item
            ),
          },
        },
      };
    }),

  applyReadReceipt: (conversationId, userId, messageIds, readAt) =>
    set((state) => {
      const existing = state.messagesByConversationId[conversationId];
      if (!existing || messageIds.length === 0) return state;
      const readSet = new Set(messageIds);
      let changed = false;

      const nextMessages = existing.messages.map((m) => {
        if (!readSet.has(m.id)) return m;
        if (Number(m.senderId) === Number(userId)) return m;
        const readers = m.seenByUserIds ?? [];
        const alreadyReader = readers.some((id) => Number(id) === Number(userId));
        const userKey = String(userId);
        const existingReadAt = m.seenAtByUserId?.[userKey];
        if (alreadyReader && (!readAt || existingReadAt === readAt)) return m;
        changed = true;
        return {
          ...m,
          seenByUserIds: alreadyReader ? readers : [...readers, userId],
          seenAtByUserId: readAt
            ? { ...(m.seenAtByUserId ?? {}), [userKey]: readAt }
            : m.seenAtByUserId,
        };
      });

      if (!changed) return state;
      return {
        messagesByConversationId: {
          ...state.messagesByConversationId,
          [conversationId]: {
            ...existing,
            messages: nextMessages,
          },
        },
      };
    }),

  applyMessageReaction: (conversationId, messageId, reactions) =>
    set((state) => {
      const existing = state.messagesByConversationId[conversationId];
      if (!existing) return state;
      let changed = false;
      const nextMessages = existing.messages.map((m) => {
        if (m.id !== messageId) return m;
        changed = true;
        return {
          ...m,
          reactions: reactions ?? {},
        };
      });
      if (!changed) return state;
      return {
        messagesByConversationId: {
          ...state.messagesByConversationId,
          [conversationId]: {
            ...existing,
            messages: nextMessages,
          },
        },
      };
    }),

  toggleOptimisticReaction: (conversationId, messageId, userId, emoji) => {
    const existing = get().messagesByConversationId[conversationId];
    if (!existing) return null;
    const target = existing.messages.find((m) => m.id === messageId);
    if (!target) return null;

    const previousReactions: Record<string, number[]> = {};
    for (const [key, list] of Object.entries(target.reactions ?? {})) {
      previousReactions[key] = [...list];
    }

    const alreadySameEmoji = (target.reactions?.[emoji] ?? []).some(
      (id) => Number(id) === Number(userId)
    );

    const nextReactions: Record<string, number[]> = {};
    for (const [key, list] of Object.entries(target.reactions ?? {})) {
      const filtered = list.filter((id) => Number(id) !== Number(userId));
      if (filtered.length > 0) {
        nextReactions[key] = filtered;
      }
    }

    if (!alreadySameEmoji) {
      nextReactions[emoji] = [...(nextReactions[emoji] ?? []), userId];
    }

    get().applyMessageReaction(conversationId, messageId, nextReactions);
    return previousReactions;
  },

  mergePresence: (entries) =>
    set((state) => {
      if (entries.length === 0) return state;
      const next = { ...state.presenceByUserId };
      for (const item of entries) {
        next[Number(item.userId)] = {
          online: Boolean(item.online),
          lastSeen: item.lastSeen ?? null,
        };
      }
      return { presenceByUserId: next };
    }),

  setPresenceSingle: (userId, online, lastSeen) =>
    set((state) => ({
      presenceByUserId: {
        ...state.presenceByUserId,
        [Number(userId)]: {
          online,
          lastSeen: online ? null : lastSeen,
        },
      },
    })),

  clearCache: () =>
    set({
      currentUserId: null,
      currentUserLoaded: false,
      activeConversationId: null,
      conversations: [],
      conversationsLoaded: false,
      messagesByConversationId: {},
      presenceByUserId: {},
    }),
}));
