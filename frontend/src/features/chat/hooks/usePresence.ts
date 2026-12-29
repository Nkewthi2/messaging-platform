import { useEffect, useMemo } from "react";
import { getUsersPresenceApi, type UserPresence } from "../api";
import websocketService from "../services/websocket.service";
import { useChatStore, type PresenceMap } from "../chat.store";

export type { PresenceMap };

const inFlightPresenceIds = new Set<number>();
let presenceSubscriberCount = 0;
let unsubscribePresenceTopic: (() => void) | null = null;

const retainPresenceSubscription = () => {
  presenceSubscriberCount += 1;
  if (presenceSubscriberCount === 1) {
    unsubscribePresenceTopic = websocketService.subscribe(
      "/topic/presence",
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
  }
  return () => {
    presenceSubscriberCount = Math.max(0, presenceSubscriberCount - 1);
    if (presenceSubscriberCount === 0 && unsubscribePresenceTopic) {
      unsubscribePresenceTopic();
      unsubscribePresenceTopic = null;
    }
  };
};

export const usePresence = (userIds: number[]) => {
  const presenceByUserId = useChatStore((s) => s.presenceByUserId);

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

    for (const id of missingIds) {
      inFlightPresenceIds.add(id);
    }

    getUsersPresenceApi(missingIds)
      .then((list) => {
        useChatStore.getState().mergePresence(list);
      })
      .catch((err) => {
        console.error("Failed to fetch presence:", err);
      })
      .finally(() => {
        for (const id of missingIds) {
          inFlightPresenceIds.delete(id);
        }
      });
  }, [idsKey]);

  useEffect(() => {
    return retainPresenceSubscription();
  }, []);

  return presenceByUserId;
};
