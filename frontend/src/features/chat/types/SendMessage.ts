export interface SendMessage {
  conversationId: number;
  senderId: number;
  text: string;
  replyTo?: string | null;
}