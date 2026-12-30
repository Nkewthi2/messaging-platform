import {
  conversation_chat,
  markConversationReadApi,
  searchGifsApi,
  searchMessagesInConversationApi,
  sendMessageApi,
  toggleMessageReactionApi,
  uploadChatImageApi,
  type GifSearchResponse,
  type SendMessageBlockPayload,
} from "../api";
import websocketService from "./websocket.service";
import { mapMessage } from "../mappers/mapMessage";
import { compressChatImage } from "../utils/compressImage";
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

export const uploadChatImage = async (file: File) => {
  const optimized = await compressChatImage(file);
  return uploadChatImageApi(optimized);
};

export const searchGifs = async (
  query: string,
  options?: { limit?: number; offset?: number }
): Promise<GifSearchResponse> => {
  return searchGifsApi(query, options);
};

export const sendMessage = async (request: SendMessage): Promise<Message> => {
  const blocks: SendMessageBlockPayload[] = [];
  if (request.gifUrls && request.gifUrls.length > 0) {
    for (const url of request.gifUrls) {
      if (url) {
        blocks.push({ type: "GIF", url });
      }
    }
  }
  if (request.imageUrls && request.imageUrls.length > 0) {
    for (const url of request.imageUrls) {
      if (url) {
        blocks.push({ type: "IMAGE", url });
      }
    }
  }
  const trimmedText = request.text?.trim() ?? "";
  if (trimmedText) {
    blocks.push({ type: "TEXT", text: trimmedText });
  }
  const response = await sendMessageApi(request.conversationId, {
    blocks,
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