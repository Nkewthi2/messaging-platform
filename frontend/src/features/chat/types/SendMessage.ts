export interface SendMessage {
  conversationId: number;
  senderId: number;
  text: string;
  imageUrls?: string[];
  replyTo?: string | null;
}