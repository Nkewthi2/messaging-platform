import type {
  MessageResponse
} from "../types/MessageResponse";

import type{
  Message
} from "../types/Message";

const API_ORIGIN = (
  (import.meta.env.VITE_API_URL as string | undefined) ??
  "http://localhost:8080/api"
).replace(/\/api\/?$/, "");

const resolveMediaUrl = (url: string): string => {
  if (url.startsWith("/api/")) {
    return `${API_ORIGIN}${url}`;
  }
  return url;
};

export const mapMessage = (
  message: MessageResponse
): Message => ({
  id: message.id,
  senderId: message.senderId,
  text:
    message.blocks.find(
      b => b.type === "TEXT"
    )?.text ?? "",
  images: message.blocks
    .filter((b) => b.type === "IMAGE" && Boolean(b.url))
    .map((b) => resolveMediaUrl(b.url as string)),
  createdAt: message.createdAt,
  replyTo: message.replyTo ?? null,
  status: "sent",
  seenByUserIds: message.seenByUserIds ?? [],
  seenAtByUserId: message.seenAtByUserId ?? {},
  reactions: message.reactions ?? {},
});