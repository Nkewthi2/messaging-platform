import {
  conversation_chat,
  markConversationReadApi,
  searchMessagesInConversationApi,
  sendMessageApi,
  toggleMessageReactionApi,
} from "../api";
import websocketService from "./websocket.service";
import { mapMessage } from "../mappers/mapMessage";
import type { Message } from "../types/Message";
import type { SendMessage } from "../types/SendMessage";

export type MessagePage = {
  messages: Message[];
  hasMore: boolean;
  nextCursor: string | null;
};

export const getMessages = async (
  conversationId: string,
  options?: { before?: string; limit?: number }
): Promise<MessagePage> => {
  const response = await conversation_chat(conversationId, options);
  if (Array.isArray(response)) {
    return {
      messages: response.map(mapMessage),
      hasMore: false,
      nextCursor: null,
    };
  }
  return {
    messages: (response.messages ?? []).map(mapMessage),
    hasMore: Boolean(response.hasMore),
    nextCursor: response.nextCursor ?? null,
  };
};

export const searchMessagesInConversation = async (
  conversationId: number,
  query: string,
  limit = 50
): Promise<Message[]> => {
  const response = await searchMessagesInConversationApi(
    conversationId,
    query,
    limit
  );
  return (response ?? []).map(mapMessage);
};

export const sendMessage = async (request: SendMessage): Promise<Message> => {
  const response = await sendMessageApi(request.conversationId, {
    blocks: [
      {
        type: "TEXT",
        text: request.text,
      },
    ],
    replyTo: request.replyTo ?? null,
  });
  return mapMessage(response);
};

export const markConversationRead = async (conversationId: number) => {
  try {
    await markConversationReadApi(conversationId);
  } catch {
    // ignore read-receipt errors so chat flow stays smooth
  }
};

export const sendTypingStatus = (conversationId: number, typing: boolean) => {
  websocketService.publish("/app/messages.typing", {
    conversationId,
    typing,
  });
};

export const toggleMessageReaction = async (
  conversationId: number,
  messageId: string,
  emoji: string
) => {
  return toggleMessageReactionApi(conversationId, messageId, emoji);
};