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

  const displayName =
    conversation.type === "PRIVATE"
      ? otherMember?.displayName ||
        otherMember?.username ||
        conversation.name ||
        members.map((m) => m.displayName || m.username).join(", ")
      : conversation.name && conversation.name.trim().length > 0
      ? conversation.name
      : members.map((m) => m.displayName || m.username).join(", ");

  return {
    id: conversation.id,
    type: conversation.type,
    name: displayName || `Conversation #${conversation.id}`,
    avatar: otherMember?.avatar ?? null,
    lastMessageId: conversation.lastMessageId,
    lastMessageText: conversation.lastMessageText ?? null,
    lastMessageAt: conversation.lastMessageAt ?? null,
    createdAt: conversation.createdAt,
    ownerId: members.find((member) => member.role === "OWNER")?.userId ?? 0,
    members,
  };
};