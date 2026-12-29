import type {
  MessageResponse
} from "../types/MessageResponse";

import type{
  Message
} from "../types/Message";

export const mapMessage = (
  message: MessageResponse
): Message => ({
  id: message.id,
  senderId: message.senderId,
  text:
    message.blocks.find(
      b => b.type === "TEXT"
    )?.text ?? "",
  createdAt: message.createdAt,
  replyTo: message.replyTo ?? null,
  status: "sent",
  seenByUserIds: message.seenByUserIds ?? [],
  seenAtByUserId: message.seenAtByUserId ?? {},
  reactions: message.reactions ?? {},
});