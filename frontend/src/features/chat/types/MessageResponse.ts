import type { MessageBlockResponse } from "./MessageBlockReponse";

export interface MessageResponse {
  id: string;
  senderId: number;
  conversationId: number;
  createdAt: string;
  blocks: MessageBlockResponse[];
  replyTo?: string | null;
  seenByUserIds?: number[];
}

export interface MessagePageResponse {
  messages: MessageResponse[];
  hasMore: boolean;
  nextCursor: string | null;
}