import type { MessageBlockResponse } from "./MessageBlockReponse";
import type { MessageType } from "./Message";

export interface MessageResponse {
  id: string;
  senderId: number;
  conversationId: number;
  type?: MessageType;
  createdAt: string;
  blocks: MessageBlockResponse[];
  replyTo?: string | null;
  seenByUserIds?: number[];
  seenAtByUserId?: Record<string, string>;
  reactions?: Record<string, number[]>;
}

export interface MessagePageResponse {
  messages: MessageResponse[];
  hasMore: boolean;
  nextCursor: string | null;
}