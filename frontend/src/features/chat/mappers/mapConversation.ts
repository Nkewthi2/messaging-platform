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
  const memberLabel = (m: (typeof members)[number]) =>
    m.nickname || m.displayName || m.username;
  const displayName =
    conversation.type === "PRIVATE"
      ? customName ||
        (otherMember ? memberLabel(otherMember) : "") ||
        members.map(memberLabel).join(", ")
      : customName || members.map(memberLabel).join(", ");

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
    lastMessageSenderId: conversation.lastMessageSenderId ?? null,
    lastMessageText: conversation.lastMessageText ?? null,
    lastMessageAt: conversation.lastMessageAt ?? null,
    unreadCount: Math.max(0, conversation.unreadCount ?? 0),
    lastMessageSeenByUserIds: conversation.lastMessageSeenByUserIds ?? [],
    createdAt: conversation.createdAt,
    ownerId: members.find((member) => member.role === "OWNER")?.userId ?? 0,
    members,
  };
};