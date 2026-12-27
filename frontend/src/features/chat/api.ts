import { api } from "../../services/api/client";
import type { ConversationReponse, ConversationType } from "./types/ConversationResponse";

export interface UserSearchResult {
  id: number;
  username: string;
  displayName?: string | null;
  avatar: string | null;
  createdAt?: string;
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

export const createConversationApi = async (
  payload: CreateConversationPayload
): Promise<ConversationReponse> => {
  const response = await api.post("/conversation/create", payload);
  return response.data;
};

export const searchUsersApi = async (
  query: string
): Promise<UserSearchResult[]> => {
  const response = await api.get("/users/search", {
    params: { q: query },
  });
  return response.data;
};

export const conversation_chat = async (conversationId: string) => {
  const response = await api.get(`/conversations/${conversationId}/messages`);
  return response.data;
};