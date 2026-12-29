export type MessageStatus = "sending" | "sent" | "failed";

export interface Message {
  id: string;
  senderId: number;
  text: string;
  createdAt: string;
  replyTo?: string | null;
  status?: MessageStatus;
  seenByUserIds?: number[];
  reactions?: Record<string, number[]>;
}