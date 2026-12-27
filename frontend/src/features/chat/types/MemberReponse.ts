export type ConversationRole =
  | "OWNER"
  | "MEMBER"
  | "ADMIN";

export interface MemberReponse {
  userId: number;
  username: string;
  displayName?: string | null;
  avatar: string | null;
  role: ConversationRole;
  joinedAt: string;
}