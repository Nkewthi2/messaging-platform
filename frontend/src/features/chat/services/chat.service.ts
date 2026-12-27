import {
  conversation_chat,
  markConversationReadApi,
  sendMessageApi,
} from "../api";
import websocketService from "./websocket.service";
import { mapMessage } from "../mappers/mapMessage";
import type { Message } from "../types/Message";
import type { SendMessage } from "../types/SendMessage";

export const getMessages = async (
  conversationId: string
): Promise<Message[]> => {
  const response = await conversation_chat(conversationId);
  return response.map(mapMessage);
};

export const sendMessage = async (request: SendMessage): Promise<Message> => {
  const response = await sendMessageApi(request.conversationId, {
    blocks: [
      {
        type: "TEXT",
        text: request.text,
      },
    ],
    replyTo: null,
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