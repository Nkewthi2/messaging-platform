export type MessageStatus = "sending" | "sent" | "failed";

export interface Message {
  id: string;
  senderId: number;
  text: string;
  images?: string[];
  createdAt: string;
  replyTo?: string | null;
  status?: MessageStatus;
  seenByUserIds?: number[];
  seenAtByUserId?: Record<string, string>;
  reactions?: Record<string, number[]>;
}