import type { MemberReponse } from "./MemberReponse";

export type ConversationType =
  | "PRIVATE"
  | "GROUP";

export interface ConversationReponse {
  id: number;
  type: ConversationType;
  name: string | null;
  avatar?: string | null;
  quickEmoji?: string | null;
  lastMessageId: string | null;
  lastMessageText?: string | null;
  lastMessageAt?: string | null;
  createdAt: string;
  members: MemberReponse[];
}