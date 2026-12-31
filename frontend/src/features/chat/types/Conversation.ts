import type { MemberReponse } from "./MemberReponse";

export interface Conversation {
  id: number;
  type: string;
  name: string;
  avatar?: string | null;
  customAvatar?: string | null;
  quickEmoji?: string | null;
  lastMessageId: string | null;
  lastMessageSenderId?: number | null;
  lastMessageText?: string | null;
  lastMessageAt?: string | null;
  unreadCount: number;
  lastMessageSeenByUserIds?: number[];
  createdAt: string;
  ownerId: number;
  members: MemberReponse[];
  isDraft?: boolean;
  draftMemberIds?: number[];
  draftCustomName?: string;
}