import { useEffect, useState } from "react";
import { getMessages } from "../services/chat.service";
import websocketService from "../services/websocket.service";
import { mapMessage } from "../mappers/mapMessage";
import type { Message } from "../types/Message"

export const useChatMessages = (conversationId?: string) => {
  const [messages, setMessages] = useState<Message[]>([]);

  useEffect(() => {
    if (!conversationId) {
      setMessages([]);
      return;
    }

    let cancelled = false;
    setMessages([]);

    getMessages(conversationId)
      .then((data) => {
        if (!cancelled) {
          setMessages(data);
        }
      })
      .catch((err) => {
        console.error("Failed to load messages:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [conversationId]);

  useEffect(() => {
    if (!conversationId) return;
    const unsubscribe = websocketService.subscribe(
      `/topic/conversations/${conversationId}`,
      (message) => {
        const mapped = mapMessage(message);
        setMessages((prev) => {
          if (mapped.id && prev.some((item) => item.id === mapped.id)) {
            return prev;
          }
          return [...prev, mapped];
        });
      }
    );
    return () => {
      unsubscribe?.();
    };
  }, [conversationId]);

  return messages;
};