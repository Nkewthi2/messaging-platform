import { useEffect, useMemo, useState } from "react";
import { getUsersPresenceApi, type UserPresence } from "../api";
import websocketService from "../services/websocket.service";

export type PresenceMap = Record<
  number,
  { online: boolean; lastSeen: string | null }
>;

export const usePresence = (userIds: number[]) => {
  const [presenceByUserId, setPresenceByUserId] = useState<PresenceMap>({});

  const idsKey = useMemo(() => {
    const unique = Array.from(
      new Set(userIds.filter((id) => Number.isFinite(id) && id > 0))
    ).sort((a, b) => a - b);
    return unique.join(",");
  }, [userIds]);

  useEffect(() => {
    if (!idsKey) return;
    const ids = idsKey.split(",").map(Number);
    let cancelled = false;

    getUsersPresenceApi(ids)
      .then((list) => {
        if (cancelled) return;
        setPresenceByUserId((prev) => {
          const next = { ...prev };
          for (const item of list) {
            next[Number(item.userId)] = {
              online: Boolean(item.online),
              lastSeen: item.lastSeen ?? null,
            };
          }
          return next;
        });
      })
      .catch((err) => {
        console.error("Failed to fetch presence:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [idsKey]);

  useEffect(() => {
    const unsubscribe = websocketService.subscribe(
      "/topic/presence",
      (event: UserPresence) => {
        if (!event || event.userId == null) return;
        setPresenceByUserId((prev) => ({
          ...prev,
          [Number(event.userId)]: {
            online: Boolean(event.online),
            lastSeen: event.online ? null : event.lastSeen ?? null,
          },
        }));
      }
    );

    return () => {
      unsubscribe?.();
    };
  }, []);

  return presenceByUserId;
};
