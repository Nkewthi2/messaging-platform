import { create } from "zustand";
import { setAuthToken, setUnauthorizedHandler } from "../../services/api/client";
import { useChatStore } from "../chat/chat.store";

type AuthStore = {
  token: string | null;
  setToken: (token: string | null) => void;
};

const initial = (() => {
  try {
    const t = localStorage.getItem("token");
    if (t) return t;
  } catch (e) {
    // ignore
  }
  return null;
})();

export const useAuthStore = create<AuthStore>((set) => ({
  token: initial,

  setToken: (token) => {
    try {
      if (token) {
        localStorage.setItem("token", token);
        setAuthToken(token);
      } else {
        localStorage.removeItem("token");
        setAuthToken(undefined);
        useChatStore.getState().clearCache();
      }
    } catch (e) {
      // ignore
    }

    set({ token });
  },
}));

setUnauthorizedHandler(() => {
  if (useAuthStore.getState().token) {
    useAuthStore.getState().setToken(null);
  }
});