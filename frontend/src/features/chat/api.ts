import { api } from "../../services/api/client";
import type { ConversationReponse, ConversationType } from "./types/ConversationResponse";
import type { MessagePageResponse, MessageResponse } from "./types/MessageResponse";

export interface UserSearchResult {
  id: number;
  username: string;
  displayName?: string | null;
  avatar: string | null;
  createdAt?: string;
}

export interface UserSearchPageResponse {
  users: UserSearchResult[];
  hasMore: boolean;
  page: number;
  size: number;
}

export interface UserPresence {
  userId: number;
  online: boolean;
  lastSeen: string | null;
}

export interface ConversationMessageSearchResult {
  conversationId: number;
  matchedMessageId: string;
  matchedText: string;
  matchedAt: string | null;
  matchCount: number;
}

export interface CreateConversationPayload {
  type: ConversationType;
  name?: string;
  memberIds: number[];
}

export const conversations = async (): Promise<ConversationReponse[]> => {
  const response = await api.get("/conversation");
  return response.data;
};

export const searchConversationsByMessageApi = async (
  query: string
): Promise<ConversationMessageSearchResult[]> => {
  const response = await api.get("/conversation/search", {
    params: { q: query },
  });
  return response.data;
};

export const createConversationApi = async (
  payload: CreateConversationPayload
): Promise<ConversationReponse> => {
  const response = await api.post("/conversation/create", payload);
  return response.data;
};

export const renameConversationApi = async (
  conversationId: number,
  name: string
): Promise<ConversationReponse> => {
  const response = await api.put(`/conversation/${conversationId}/name`, {
    name,
  });
  return response.data;
};

export const updateConversationAvatarApi = async (
  conversationId: number,
  avatar: string | null
): Promise<ConversationReponse> => {
  const response = await api.put(`/conversation/${conversationId}/avatar`, {
    avatar,
  });
  return response.data;
};

export const updateConversationEmojiApi = async (
  conversationId: number,
  emoji: string | null
): Promise<ConversationReponse> => {
  const response = await api.put(`/conversation/${conversationId}/emoji`, {
    emoji,
  });
  return response.data;
};

export const updateMemberNicknameApi = async (
  conversationId: number,
  targetUserId: number,
  nickname: string | null
): Promise<ConversationReponse> => {
  const response = await api.put(
    `/conversation/${conversationId}/members/${targetUserId}/nickname`,
    { nickname }
  );
  return response.data;
};

export const searchUsersApi = async (
  query: string,
  options?: { page?: number; size?: number }
): Promise<UserSearchPageResponse | UserSearchResult[]> => {
  const params: Record<string, string | number> = { q: query };
  if (options?.page != null) params.page = options.page;
  if (options?.size != null) params.size = options.size;
  const response = await api.get("/users/search", { params });
  return response.data;
};

export const conversation_chat = async (
  conversationId: string,
  options?: { before?: string; limit?: number }
): Promise<MessagePageResponse | MessageResponse[]> => {
  const params: Record<string, string | number> = {};
  if (options?.before) params.before = options.before;
  if (options?.limit) params.limit = options.limit;

  const response = await api.get(`/conversations/${conversationId}/messages`, {
    params,
  });
  return response.data;
};

export const searchMessagesInConversationApi = async (
  conversationId: number,
  query: string,
  limit = 50
): Promise<MessageResponse[]> => {
  const response = await api.get(
    `/conversations/${conversationId}/messages/search`,
    {
      params: { q: query, limit },
    }
  );
  return response.data;
};

export type SendMessageBlockPayload =
  | { type: "TEXT"; text: string }
  | { type: "IMAGE"; url: string }
  | { type: "GIF"; url: string };

export interface MediaUploadResponse {
  url: string;
  key: string;
  contentType: string;
  size: number;
}

export interface GifItem {
  id: string;
  title: string;
  previewUrl: string;
  url: string;
  width: number;
  height: number;
}

export interface GifSearchResponse {
  gifs: GifItem[];
  hasMore: boolean;
  nextOffset: number;
}

export const searchGifsApi = async (
  query: string,
  options?: { limit?: number; offset?: number }
): Promise<GifSearchResponse> => {
  const params: Record<string, string | number> = { q: query };
  if (options?.limit != null) params.limit = options.limit;
  if (options?.offset != null) params.offset = options.offset;
  const response = await api.get("/media/gifs", { params });
  return response.data;
};

export const uploadChatImageApi = async (
  file: File
): Promise<MediaUploadResponse> => {
  const formData = new FormData();
  formData.append("file", file);
  const response = await api.post("/media/upload", formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });
  return response.data;
};

export const sendMessageApi = async (
  conversationId: number,
  payload: {
    blocks: SendMessageBlockPayload[];
    replyTo?: string | null;
  }
) => {
  const response = await api.post(
    `/conversations/${conversationId}/messages`,
    payload
  );
  return response.data;
};

export interface MessageReactionResponse {
  conversationId: number;
  messageId: string;
  reactions: Record<string, number[]>;
}

export const markConversationReadApi = async (conversationId: number) => {
  const response = await api.post(`/conversations/${conversationId}/messages/read`);
  return response.data;
};

export const toggleMessageReactionApi = async (
  conversationId: number,
  messageId: string,
  emoji: string
): Promise<MessageReactionResponse> => {
  const response = await api.post(
    `/conversations/${conversationId}/messages/${encodeURIComponent(messageId)}/reactions`,
    { emoji }
  );
  return response.data;
};

export const getUsersPresenceApi = async (
  ids: number[]
): Promise<UserPresence[]> => {
  if (ids.length === 0) return [];
  const response = await api.get("/users/presence", {
    params: { ids: ids.join(",") },
  });
  return response.data;
};