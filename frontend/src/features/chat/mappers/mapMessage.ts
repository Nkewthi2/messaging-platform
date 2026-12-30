import type {
  MessageResponse
} from "../types/MessageResponse";

import type {
  Message,
  MessageType,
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

const isGifUrl = (url?: string | null): boolean => {
  if (!url) return false;
  const lower = url.toLowerCase();
  const pathPart = lower.split("?")[0];
  return pathPart.endsWith(".gif") || lower.includes("giphy.com");
};

const resolveMessageType = (message: MessageResponse): MessageType => {
  if (message.type) return message.type;
  let hasText = false;
  let hasImage = false;
  let hasGif = false;

  for (const block of message.blocks ?? []) {
    if (block.type === "TEXT" && block.text && block.text.trim()) {
      hasText = true;
    } else if (block.type === "GIF" && block.url) {
      hasGif = true;
    } else if (block.type === "IMAGE" && block.url) {
      if (isGifUrl(block.url)) {
        hasGif = true;
      } else {
        hasImage = true;
      }
    }
  }

  if (hasGif && !hasText && !hasImage) return "GIF";
  if ((hasImage || hasGif) && hasText) return "TEXT_IMAGE";
  if (hasImage || hasGif) return "IMAGE";
  return "TEXT";
};

export const mapMessage = (
  message: MessageResponse
): Message => ({
  id: message.id,
  senderId: message.senderId,
  type: resolveMessageType(message),
  text:
    message.blocks.find(
      b => b.type === "TEXT"
    )?.text ?? "",
  images: message.blocks
    .filter((b) => (b.type === "IMAGE" || b.type === "GIF") && Boolean(b.url))
    .map((b) => resolveMediaUrl(b.url as string)),
  createdAt: message.createdAt,
  replyTo: message.replyTo ?? null,
  status: "sent",
  seenByUserIds: message.seenByUserIds ?? [],
  seenAtByUserId: message.seenAtByUserId ?? {},
  reactions: message.reactions ?? {},
});