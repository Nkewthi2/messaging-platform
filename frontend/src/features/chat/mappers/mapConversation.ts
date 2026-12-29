import type { ConversationReponse } from "../types/ConversationResponse";
import type { Conversation } from "../types/Conversation";

export const mapConversation = (
  conversation: ConversationReponse,
  currentUserId?: number | null
): Conversation => {
  const members = conversation.members ?? [];
  const otherMember =
    conversation.type === "PRIVATE" && currentUserId != null
      ? members.find((m) => m.userId !== currentUserId)
      : undefined;

  const customName = conversation.name?.trim();
  const displayName =
    conversation.type === "PRIVATE"
      ? customName ||
        otherMember?.displayName ||
        otherMember?.username ||
        members.map((m) => m.displayName || m.username).join(", ")
      : customName || members.map((m) => m.displayName || m.username).join(", ");

  const customAvatar =
    conversation.type === "GROUP" ? conversation.avatar?.trim() || null : null;

  return {
    id: conversation.id,
    type: conversation.type,
    name: displayName || `Conversation #${conversation.id}`,
    avatar:
      conversation.type === "GROUP"
        ? customAvatar
        : otherMember?.avatar ?? null,
    customAvatar,
    quickEmoji: conversation.quickEmoji?.trim() || null,
    lastMessageId: conversation.lastMessageId,
    lastMessageText: conversation.lastMessageText ?? null,
    lastMessageAt: conversation.lastMessageAt ?? null,
    createdAt: conversation.createdAt,
    ownerId: members.find((member) => member.role === "OWNER")?.userId ?? 0,
    members,
  };
};