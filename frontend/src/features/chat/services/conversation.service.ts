import {
  conversations,
  createConversationApi,
  renameConversationApi,
  searchUsersApi,
  updateConversationAvatarApi,
  updateConversationEmojiApi,
  updateMemberNicknameApi,
  type CreateConversationPayload,
  type UserSearchResult,
} from "../api";
import { mapConversation } from "../mappers/mapConversation";
import type { Conversation } from "../types/Conversation";

export const getConversations = async (
  currentUserId?: number | null
): Promise<Conversation[]> => {
  const response = await conversations();
  return response.map((c) => mapConversation(c, currentUserId));
};

export const createConversation = async (
  payload: CreateConversationPayload,
  currentUserId?: number | null
): Promise<Conversation> => {
  const response = await createConversationApi(payload);
  return mapConversation(response, currentUserId);
};

export const renameConversation = async (
  conversationId: number,
  name: string,
  currentUserId?: number | null
): Promise<Conversation> => {
  const response = await renameConversationApi(conversationId, name);
  return mapConversation(response, currentUserId);
};

export const updateConversationAvatar = async (
  conversationId: number,
  avatar: string | null,
  currentUserId?: number | null
): Promise<Conversation> => {
  const response = await updateConversationAvatarApi(conversationId, avatar);
  return mapConversation(response, currentUserId);
};

export const updateConversationEmoji = async (
  conversationId: number,
  emoji: string | null,
  currentUserId?: number | null
): Promise<Conversation> => {
  const response = await updateConversationEmojiApi(conversationId, emoji);
  return mapConversation(response, currentUserId);
};

export const updateMemberNickname = async (
  conversationId: number,
  targetUserId: number,
  nickname: string | null,
  currentUserId?: number | null
): Promise<Conversation> => {
  const response = await updateMemberNicknameApi(
    conversationId,
    targetUserId,
    nickname
  );
  return mapConversation(response, currentUserId);
};

export interface UserSearchPage {
  users: UserSearchResult[];
  hasMore: boolean;
  page: number;
}

export const searchUsers = async (
  query: string,
  options?: { page?: number; size?: number }
): Promise<UserSearchPage> => {
  const response = await searchUsersApi(query, options);
  if (Array.isArray(response)) {
    return {
      users: response,
      hasMore: false,
      page: options?.page ?? 0,
    };
  }
  return {
    users: response.users ?? [],
    hasMore: Boolean(response.hasMore),
    page: response.page ?? options?.page ?? 0,
  };
};