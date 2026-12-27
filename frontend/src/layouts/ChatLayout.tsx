import type { ReactNode } from "react";
import type { Conversation } from "../features/chat/types/Conversation";
import Header from "../components/Header";
import ChatList from "../features/chat/components/ChatList";
import ChatPanel from "../features/chat/components/ChatPanel";
import websocketService from "../features/chat/services/websocket.service";
import { useState, useEffect } from "react";
import { api } from "../services/api/client";
import { useAuthStore } from "../features/auth/auth.store";
import { t } from "../i18n";

type Props = {
  children?: ReactNode;
};

export default function ChatLayout({ children }: Props) {
  const token = useAuthStore((s) => s.token);

  useEffect(() => {
    if (!token) return;
    websocketService.connect(token);
    return () => {
      websocketService.disconnect();
    };
  }, [token]);

  const [selectedConversation, setSelectedConversation] = useState<Conversation | null>(null);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);

  useEffect(() => {
    let mounted = true;
    api.get('/users/me')
      .then(resp => {
        if (!mounted) return;
        setCurrentUserId(resp.data?.id ?? null);
      })
      .catch(() => {
        if (!mounted) return;
        setCurrentUserId(null);
      });
    return () => { mounted = false };
  }, []);

  void children;

  return (
    <div className="h-[100dvh] flex flex-col bg-background text-text overflow-hidden">
      <Header />
      <div className="flex-1 min-h-0 bg-transparent overflow-hidden flex gap-2 sm:gap-4 p-2 sm:p-4">
        <aside
          className={`${
            selectedConversation ? "hidden md:block" : "block"
          } w-full md:w-80 lg:w-96 flex-none min-h-0`}
        >
          <div className="h-full border border-border rounded-[12px] bg-surface overflow-auto">
            <ChatList
              currentUserId={currentUserId}
              selectedConversation={selectedConversation}
              onSelect={setSelectedConversation}
              onSelectedConversationUpdated={setSelectedConversation}
            />
          </div>
        </aside>

        <main
          className={`${
            selectedConversation ? "block" : "hidden md:block"
          } flex-1 min-w-0 min-h-0`}
        >
          <div className="h-full border border-border rounded-[12px] bg-surface flex flex-col overflow-hidden">
            {selectedConversation ? (
              <ChatPanel
                owner_id={currentUserId ?? undefined}
                conversation={selectedConversation}
                onBack={() => setSelectedConversation(null)}
                onConversationRenamed={setSelectedConversation}
                onDraftPromoted={setSelectedConversation}
              />
            ) : (
              <div className="flex-1 flex items-center justify-center text-muted-text px-4 text-center">
                {t("chat.start")}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}