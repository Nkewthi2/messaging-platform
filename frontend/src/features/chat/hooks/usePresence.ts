import { useEffect, useMemo } from "react";
import { getUsersPresenceApi, type UserPresence } from "../api";
import websocketService from "../services/websocket.service";
import { useChatStore, type PresenceMap } from "../chat.store";

export type { PresenceMap };

const MAX_PRESENCE_BATCH_SIZE = 100;
const inFlightPresenceIds = new Set<number>();
let presenceSubscriberCount = 0;
let subscribedUserId: number | null = null;
let unsubscribePresenceTopic: (() => void) | null = null;

const retainPresenceSubscription = (currentUserId: number | null) => {
  if (currentUserId == null) {
    return () => {};
  }

  presenceSubscriberCount += 1;
  if (subscribedUserId !== currentUserId) {
    unsubscribePresenceTopic?.();
    unsubscribePresenceTopic = websocketService.subscribe(
      `/topic/users/${currentUserId}/presence`,
      (event: UserPresence) => {
        if (!event || event.userId == null) return;
        useChatStore
          .getState()
          .setPresenceSingle(
            Number(event.userId),
            Boolean(event.online),
            event.lastSeen ?? null
          );
      }
    );
    subscribedUserId = currentUserId;
  }

  return () => {
    presenceSubscriberCount = Math.max(0, presenceSubscriberCount - 1);
    if (presenceSubscriberCount === 0 && unsubscribePresenceTopic) {
      unsubscribePresenceTopic();
      unsubscribePresenceTopic = null;
      subscribedUserId = null;
    }
  };
};

export const usePresence = (userIds: number[]) => {
  const presenceByUserId = useChatStore((s) => s.presenceByUserId);
  const currentUserId = useChatStore((s) => s.currentUserId);

  const idsKey = useMemo(() => {
    const unique = Array.from(
      new Set(userIds.filter((id) => Number.isFinite(id) && id > 0))
    ).sort((a, b) => a - b);
    return unique.join(",");
  }, [userIds]);

  useEffect(() => {
    if (!idsKey) return;
    const cached = useChatStore.getState().presenceByUserId;
    const missingIds = idsKey
      .split(",")
      .map(Number)
      .filter((id) => !(id in cached) && !inFlightPresenceIds.has(id));

    if (missingIds.length === 0) return;

    for (let i = 0; i < missingIds.length; i += MAX_PRESENCE_BATCH_SIZE) {
      const batch = missingIds.slice(i, i + MAX_PRESENCE_BATCH_SIZE);
      for (const id of batch) {
        inFlightPresenceIds.add(id);
      }

      getUsersPresenceApi(batch)
        .then((list) => {
          useChatStore.getState().mergePresence(list);
        })
        .catch((err) => {
          console.error("Failed to fetch presence:", err);
        })
        .finally(() => {
          for (const id of batch) {
            inFlightPresenceIds.delete(id);
          }
        });
    }
  }, [idsKey]);

  useEffect(() => {
    return retainPresenceSubscription(currentUserId);
  }, [currentUserId]);

  return presenceByUserId;
};
