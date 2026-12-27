import { useEffect, useRef, useState } from "react";
import { t } from "../../../i18n";
import { useChatMessages } from "../hooks/useChatMessages";
import { sendMessage } from "../services/chat.service";
import { Send } from "lucide-react";
import type { MemberReponse } from "../types/MemberReponse";
import UserAvatar from "../../../components/UserAvatar";

type Props = {
  owner_id?: number;
  title?: string;
  conversationId?: string;
  members?: MemberReponse[];
};

const formatTime = (iso?: string) => {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

export default function ChatPanel({
  owner_id,
  title,
  conversationId,
  members = [],
}: Props) {
  const messages = useChatMessages(conversationId);
  const [message, setMessage] = useState("");
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, conversationId]);

  const handleSend = () => {
    const trimmed = message.trim();
    if (!trimmed || !conversationId || !owner_id) {
      return;
    }

    sendMessage({
      conversationId: Number(conversationId),
      senderId: owner_id,
      text: trimmed,
    });

    setMessage("");
  };

  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-border text-text font-semibold">
        {title ?? t("chat.title")}
      </div>

      <div className="flex-1 p-3 overflow-auto">
        {messages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-muted-text">
            {t("chat.empty")}
          </div>
        ) : (
          messages.map((m) => {
            const isOwner = m.senderId === owner_id;
            const timeLabel = formatTime(m.createdAt);
            const sender = !isOwner
              ? members.find((member) => member.userId === m.senderId)
              : undefined;
            return (
              <div
                key={m.id}
                className={`flex mb-3 ${
                  isOwner ? "justify-end" : "justify-start"
                }`}
              >
                {!isOwner && (
                  <UserAvatar
                    src={sender?.avatar}
                    name={sender?.displayName || sender?.username}
                    sizeClassName="w-8 h-8"
                    textClassName="text-xs"
                    className="mr-2 self-end"
                  />
                )}

                <div className="max-w-[70%] flex flex-col">
                  <div
                    className={`px-4 py-2 rounded-2xl break-words ${
                      isOwner
                        ? "bg-primary text-primary-text"
                        : "bg-background-click text-text"
                    }`}
                  >
                    {m.text}
                  </div>
                  {timeLabel && (
                    <span
                      className={`text-xs text-muted-text mt-1 ${
                        isOwner ? "text-right" : "text-left"
                      }`}
                    >
                      {timeLabel}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      <div className="flex p-3 border-t border-border gap-2">
        <input
          value={message}
          placeholder={t("chat.placeholder")}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleSend();
            }
          }}
          className="w-full px-3 py-2 rounded-md border border-border bg-surface text-text placeholder:text-muted-text outline-none"
        />
        {message.trim() && (
          <button
            type="button"
            disabled={!message.trim()}
            onClick={handleSend}
            aria-label={t("chat.send")}
            className="p-2 rounded-full transition-colors"
          >
            <Send size={20} className="text-primary" />
          </button>
        )}
      </div>
    </div>
  );
}