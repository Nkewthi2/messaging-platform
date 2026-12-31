import type { ReactNode } from "react";
import type { Conversation } from "../features/chat/types/Conversation";
import Header from "../components/Header";
import PushPromptBanner from "../features/notifications/components/PushPromptBanner";
import ChatList from "../features/chat/components/ChatList";
import ChatPanel from "../features/chat/components/ChatPanel";
import ChatInfoPanel from "../features/chat/components/ChatInfoPanel";
import websocketService from "../features/chat/services/websocket.service";
import { useState, useEffect } from "react";
import { AlertCircle, RotateCcw } from "lucide-react";
import { api } from "../services/api/client";
import { useAuthStore } from "../features/auth/auth.store";
import { useChatStore } from "../features/chat/chat.store";
import { t } from "../i18n";
import { useLocale } from "../i18n/useLocale";

type Props = {
  children?: ReactNode;
};

export default function ChatLayout({ children }: Props) {
  useLocale();
  const token = useAuthStore((s) => s.token);

  useEffect(() => {
    if (!token) return;
    websocketService.connect(token);
    return () => {
      websocketService.disconnect();
    };
  }, [token]);

  const [selectedConversation, setSelectedConversation] = useState<Conversation | null>(null);
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [jumpToMessage, setJumpToMessage] = useState<{
    id: string;
    token: number;
  } | null>(null);
  const currentUserId = useChatStore((s) => s.currentUserId);
  const currentUserLoaded = useChatStore((s) => s.currentUserLoaded);
  const conversations = useChatStore((s) => s.conversations);
  const [connectionError, setConnectionError] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const handleSelectConversation = (conversation: Conversation) => {
    setSelectedConversation(conversation);
    if (!conversation.isDraft) {
      useChatStore.getState().setActiveConversationId(conversation.id);
      useChatStore.getState().clearUnreadCount(conversation.id);
    } else {
      useChatStore.getState().setActiveConversationId(null);
    }
  };

  useEffect(() => {
    const activeId =
      selectedConversation && !selectedConversation.isDraft
        ? selectedConversation.id
        : null;
    useChatStore.getState().setActiveConversationId(activeId);
    return () => {
      useChatStore.getState().setActiveConversationId(null);
    };
  }, [selectedConversation]);

  useEffect(() => {
    const totalUnread = conversations.reduce(
      (sum, c) => sum + (c.unreadCount ?? 0),
      0
    );
    const baseTitle = t("app.title");
    document.title =
      totalUnread > 0
        ? `(${totalUnread > 99 ? "99+" : totalUnread}) ${baseTitle}`
        : baseTitle;
    return () => {
      document.title = baseTitle;
    };
  }, [conversations]);

  // Open conversation from ?conversationId=... (e.g., after clicking a Web Push notification)
  useEffect(() => {
    if (conversations.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const rawId = params.get("conversationId");
    if (!rawId) return;

    const targetId = Number(rawId);
    if (!Number.isFinite(targetId)) return;

    const target = conversations.find((c) => Number(c.id) === targetId);
    if (target) {
      params.delete("conversationId");
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
      window.history.replaceState({}, "", nextUrl);
      queueMicrotask(() => {
        handleSelectConversation(target);
      });
    }
  }, [conversations]);

  // Handle OPEN_CONVERSATION message posted from Service Worker on notification click
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }
    const handleSwMessage = (event: MessageEvent) => {
      const payload = event.data;
      if (payload?.type !== "OPEN_CONVERSATION" || payload.conversationId == null) {
        return;
      }
      const targetId = Number(payload.conversationId);
      const target = useChatStore
        .getState()
        .conversations.find((c) => Number(c.id) === targetId);
      if (target) {
        handleSelectConversation(target);
      }
    };
    navigator.serviceWorker.addEventListener("message", handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", handleSwMessage);
    };
  }, []);

  useEffect(() => {
    if (currentUserLoaded && currentUserId != null && refreshKey === 0) {
      setConnectionError(false);
      return;
    }

    let mounted = true;
    setConnectionError(false);
    api.get('/users/me')
      .then(resp => {
        if (!mounted) return;
        useChatStore.getState().setCurrentUserId(resp.data?.id ?? null);
        setConnectionError(false);
      })
      .catch(() => {
        if (!mounted) return;
        setConnectionError(true);
      });
    return () => { mounted = false };
  }, [currentUserLoaded, currentUserId, refreshKey]);

  const handleRetryConnection = () => {
    setRefreshKey((prev) => prev + 1);
  };

  void children;

  return (
    <div className="h-[100dvh] flex flex-col bg-background text-text overflow-hidden">
      <Header />
      <PushPromptBanner />
      {connectionError && (
        <div className="px-3 py-2 bg-red-500/10 border-b border-red-500/30 flex items-center justify-center gap-3 text-sm text-red-500">
          <AlertCircle className="w-4 h-4 flex-none" />
          <span>{t("chat.connectionError")}</span>
          <button
            type="button"
            onClick={handleRetryConnection}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-500 text-white text-xs font-medium hover:bg-red-600 transition-colors flex-none"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t("chat.retry")}</span>
          </button>
        </div>
      )}
      <div className="flex-1 min-h-0 bg-transparent overflow-hidden flex gap-2 sm:gap-4 p-2 sm:p-4">
        <aside
          className={`${
            selectedConversation ? "hidden md:block" : "block"
          } w-full md:w-80 lg:w-96 flex-none min-h-0`}
        >
          <div className="h-full border border-border rounded-[12px] bg-surface overflow-auto">
            <ChatList
              currentUserId={currentUserId}
              refreshKey={refreshKey}
              selectedConversation={selectedConversation}
              onSelect={handleSelectConversation}
              onSelectedConversationUpdated={setSelectedConversation}
            />
          </div>
        </aside>

        <main
          className={`${
            selectedConversation
              ? isInfoOpen
                ? "hidden md:block"
                : "block"
              : "hidden md:block"
          } flex-1 min-w-0 min-h-0`}
        >
          <div className="h-full border border-border rounded-[12px] bg-surface flex flex-col overflow-hidden">
            {selectedConversation ? (
              <ChatPanel
                owner_id={currentUserId ?? undefined}
                conversation={selectedConversation}
                isInfoOpen={isInfoOpen}
                jumpToMessage={jumpToMessage}
                onToggleInfo={() => setIsInfoOpen((prev) => !prev)}
                onBack={() => {
                  setIsInfoOpen(false);
                  setJumpToMessage(null);
                  setSelectedConversation(null);
                }}
                onConversationRenamed={setSelectedConversation}
                onDraftPromoted={handleSelectConversation}
              />
            ) : (
              <div className="flex-1 flex items-center justify-center text-muted-text px-4 text-center">
                {t("chat.start")}
              </div>
            )}
          </div>
        </main>

        {selectedConversation && (
          <aside
            className={`${
              isInfoOpen ? "block" : "hidden md:block"
            } w-full md:w-72 lg:w-80 flex-none min-h-0`}
          >
            <div className="h-full border border-border rounded-[12px] bg-surface overflow-hidden">
              <ChatInfoPanel
                conversation={selectedConversation}
                currentUserId={currentUserId}
                onCloseMobile={() => setIsInfoOpen(false)}
                onConversationUpdated={setSelectedConversation}
                onSelectSearchMessage={(msg) => {
                  setJumpToMessage({ id: msg.id, token: Date.now() });
                  setIsInfoOpen(false);
                }}
              />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}