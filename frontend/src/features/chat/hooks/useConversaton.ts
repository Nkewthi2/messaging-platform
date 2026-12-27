import { useCallback, useEffect, useState } from "react";
import { getConversations } from "../services/conversation.service";
import websocketService from "../services/websocket.service";
import { mapConversation } from "../mappers/mapConversation";
import type { Conversation } from "../types/Conversation";
import type { ConversationReponse } from "../types/ConversationResponse";

const sortTimestamp = (c: Conversation): number => {
  const raw = c.lastMessageAt ?? c.createdAt;
  const ts = raw ? Date.parse(raw) : 0;
  return Number.isNaN(ts) ? 0 : ts;
};

const sortConversations = (list: Conversation[]): Conversation[] =>
  [...list].sort((a, b) => sortTimestamp(b) - sortTimestamp(a));

export const useConversation = (currentUserId?: number | null) => {
  const [conversations, setConversations] = useState<Conversation[]>([]);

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
    getConversations(currentUserId)
      .then((data) => {
        if (!cancelled) {
          setConversations(sortConversations(data));
        }
      })
      .catch((err) => {
        console.error("Failed to load conversations:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [currentUserId]);

  useEffect(() => {
    if (!currentUserId) return;

    const unsubscribe = websocketService.subscribe(
      `/topic/users/${currentUserId}/conversations`,
      (payload: ConversationReponse) => {
        const mapped = mapConversation(payload, currentUserId);
        upsertConversation(mapped);
      }
    );

    return () => {
      unsubscribe?.();
    };
  }, [currentUserId, upsertConversation]);

  return { conversations, upsertConversation };
};