export interface SendMessage {
  conversationId: number;
  senderId: number;
  text: string;
  imageUrls?: string[];
  gifUrls?: string[];
  replyTo?: string | null;
}