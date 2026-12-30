export type MessageStatus = "sending" | "sent" | "failed";
export type MessageType = "TEXT" | "IMAGE" | "TEXT_IMAGE" | "GIF";

export interface Message {
  id: string;
  senderId: number;
  type?: MessageType;
  text: string;
  images?: string[];
  createdAt: string;
  replyTo?: string | null;
  status?: MessageStatus;
  seenByUserIds?: number[];
  seenAtByUserId?: Record<string, string>;
  reactions?: Record<string, number[]>;
}