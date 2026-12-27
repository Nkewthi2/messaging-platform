import { useEffect, useRef, useState } from "react";
import { t } from "../../../i18n";
import { useChatMessages } from "../hooks/useChatMessages";
import { sendMessage, sendTypingStatus } from "../services/chat.service";
import {
  createConversation,
  renameConversation,
} from "../services/conversation.service";
import { ArrowLeft, Check, Pencil, RotateCcw, Send, X } from "lucide-react";
import type { Conversation } from "../types/Conversation";
import type { ConversationType } from "../types/ConversationResponse";
import type { Message } from "../types/Message";
import UserAvatar from "../../../components/UserAvatar";

type Props = {
  owner_id?: number;
  conversation: Conversation;
  onBack?: () => void;
  onConversationRenamed?: (conversation: Conversation) => void;
  onDraftPromoted?: (conversation: Conversation) => void;
};

const formatTime = (iso?: string) => {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

export default function ChatPanel({
  owner_id,
  conversation,
  onBack,
  onConversationRenamed,
  onDraftPromoted,
}: Props) {
  const isDraft = Boolean(conversation.isDraft);
  const title = conversation.name;
  const members = conversation.members ?? [];
  const conversationId = isDraft ? undefined : String(conversation.id);

  const {
    messages,
    typingUsers,
    addOptimisticMessage,
    resolveOptimisticMessage,
    markOptimisticStatus,
  } = useChatMessages(conversationId, owner_id);

  const [message, setMessage] = useState("");
  const [isRenaming, setIsRenaming] = useState(false);
  const [nameInput, setNameInput] = useState(title ?? "");
  const [renaming, setRenaming] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const draftPromotionRef = useRef<Promise<Conversation> | null>(null);

  const isTypingRef = useRef(false);
  const lastTypingSentRef = useRef(0);
  const stopTypingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopTyping = (convId?: string) => {
    if (stopTypingTimerRef.current) {
      clearTimeout(stopTypingTimerRef.current);
      stopTypingTimerRef.current = null;
    }
    if (isTypingRef.current && convId) {
      isTypingRef.current = false;
      sendTypingStatus(Number(convId), false);
    }
  };

  useEffect(() => {
    setIsRenaming(false);
    setNameInput(title ?? "");
    setRenameError(null);
    draftPromotionRef.current = null;

    return () => {
      stopTyping(conversationId);
    };
  }, [conversation.id, conversationId, title]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, typingUsers, conversation.id]);

  const handleInputChange = (value: string) => {
    setMessage(value);
    if (!conversationId) return;

    const trimmed = value.trim();
    if (!trimmed) {
      stopTyping(conversationId);
      return;
    }

    const now = Date.now();
    if (!isTypingRef.current || now - lastTypingSentRef.current > 1500) {
      isTypingRef.current = true;
      lastTypingSentRef.current = now;
      sendTypingStatus(Number(conversationId), true);
    }

    if (stopTypingTimerRef.current) {
      clearTimeout(stopTypingTimerRef.current);
    }
    stopTypingTimerRef.current = setTimeout(() => {
      stopTyping(conversationId);
    }, 3500);
  };

  const handleRenameSubmit = async () => {
    if (renaming) return;
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setRenameError("Tên hội thoại không được để trống.");
      return;
    }

    if (isDraft) {
      onConversationRenamed?.({
        ...conversation,
        name: trimmed,
        draftCustomName: trimmed,
      });
      setIsRenaming(false);
      return;
    }

    if (!conversationId) return;
    setRenaming(true);
    setRenameError(null);
    try {
      const updated = await renameConversation(
        Number(conversationId),
        trimmed,
        owner_id
      );
      onConversationRenamed?.(updated);
      setIsRenaming(false);
    } catch {
      setRenameError(t("common.error"));
    } finally {
      setRenaming(false);
    }
  };

  const ensureRealConversation = async (): Promise<Conversation> => {
    if (!isDraft) return conversation;
    if (!draftPromotionRef.current) {
      const type: ConversationType =
        conversation.type === "GROUP" ? "GROUP" : "PRIVATE";
      draftPromotionRef.current = createConversation(
        {
          type,
          name: conversation.draftCustomName,
          memberIds: conversation.draftMemberIds ?? [],
        },
        owner_id
      ).catch((err) => {
        draftPromotionRef.current = null;
        throw err;
      });
    }
    return draftPromotionRef.current;
  };

  const dispatchMessage = async (tempId: string, text: string) => {
    if (!owner_id) return;
    try {
      const targetConversation = await ensureRealConversation();
      const saved = await sendMessage({
        conversationId: targetConversation.id,
        senderId: owner_id,
        text,
      });
      resolveOptimisticMessage(tempId, saved);
      if (isDraft) {
        onDraftPromoted?.({
          ...targetConversation,
          lastMessageId: saved.id,
          lastMessageText: saved.text,
          lastMessageAt: saved.createdAt,
        });
      }
    } catch {
      markOptimisticStatus(tempId, "failed");
    }
  };

  const handleSend = () => {
    const trimmed = message.trim();
    if (!trimmed || !owner_id) {
      return;
    }

    stopTyping(conversationId);

    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const tempMessage: Message = {
      id: tempId,
      senderId: owner_id,
      text: trimmed,
      createdAt: new Date().toISOString(),
      status: "sending",
      seenByUserIds: [],
    };

    addOptimisticMessage(tempMessage);
    setMessage("");
    void dispatchMessage(tempId, trimmed);
  };

  const handleRetry = (failedMsg: Message) => {
    markOptimisticStatus(failedMsg.id, "sending");
    void dispatchMessage(failedMsg.id, failedMsg.text);
  };

  const lastOwnSentMessageId = [...messages]
    .reverse()
    .find(
      (m) =>
        owner_id != null &&
        Number(m.senderId) === Number(owner_id) &&
        (m.status ?? "sent") === "sent"
    )?.id;

  const isGroupChat = members.length > 2;

  return (
    <div className="flex flex-col h-full">
      <div className="p-3 sm:p-4 border-b border-border flex items-center justify-between gap-2">
        {onBack && !isRenaming && (
          <button
            type="button"
            onClick={onBack}
            title="Quay lại danh sách"
            aria-label="Quay lại danh sách"
            className="md:hidden p-1.5 -ml-1 rounded-md text-text hover:bg-background transition-colors flex-none"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}
        {isRenaming ? (
          <div className="flex-1 flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={100}
                autoFocus
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleRenameSubmit();
                  } else if (e.key === "Escape") {
                    setIsRenaming(false);
                    setNameInput(title ?? "");
                    setRenameError(null);
                  }
                }}
                placeholder="Nhập tên hội thoại..."
                className="flex-1 px-2.5 py-1 rounded-md border border-border bg-background text-text placeholder:text-muted-text text-sm outline-none"
              />
              <button
                type="button"
                disabled={renaming}
                onClick={handleRenameSubmit}
                title={t("common.save")}
                aria-label={t("common.save")}
                className="p-1.5 rounded-md bg-primary text-primary-text disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={renaming}
                onClick={() => {
                  setIsRenaming(false);
                  setNameInput(title ?? "");
                  setRenameError(null);
                }}
                title={t("common.cancel")}
                aria-label={t("common.cancel")}
                className="p-1.5 rounded-md border border-border text-text hover:bg-background"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renameError && (
              <span className="text-xs text-red-500">{renameError}</span>
            )}
          </div>
        ) : (
          <>
            <div className="flex-1 min-w-0 text-text font-semibold truncate">
              {title ?? t("chat.title")}
            </div>
            <button
              type="button"
              onClick={() => {
                setNameInput(title ?? "");
                setRenameError(null);
                setIsRenaming(true);
              }}
              title="Đổi tên hội thoại"
              aria-label="Đổi tên hội thoại"
              className="p-1.5 rounded-md text-muted-text hover:text-text hover:bg-background transition-colors flex-none"
            >
              <Pencil className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      <div className="flex-1 p-3 overflow-auto">
        {messages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-muted-text">
            {t("chat.empty")}
          </div>
        ) : (
          messages.map((m) => {
            const isOwner =
              owner_id != null && Number(m.senderId) === Number(owner_id);
            const timeLabel = formatTime(m.createdAt);
            const sender = !isOwner
              ? members.find(
                  (member) => Number(member.userId) === Number(m.senderId)
                )
              : undefined;
            const senderName = sender?.displayName || sender?.username;
            const status = m.status ?? "sent";
            const seenCount = (m.seenByUserIds ?? []).length;
            const isLastOwnSent = isOwner && m.id === lastOwnSentMessageId;

            return (
              <div
                key={m.id}
                className={`flex mb-3 ${
                  isOwner ? "justify-end" : "justify-start"
                }`}
              >
                <div
                  className={`group max-w-[85%] sm:max-w-[72%] flex flex-col ${
                    isOwner ? "items-end" : "items-start"
                  }`}
                >
                  {!isOwner && senderName && (
                    <span className="text-xs text-muted-text ml-10 overflow-hidden max-h-0 opacity-0 group-hover:max-h-5 group-hover:mb-1 group-hover:opacity-100 transition-all duration-150">
                      {senderName}
                    </span>
                  )}

                  <div className="flex items-end gap-2">
                    {!isOwner && (
                      <UserAvatar
                        src={sender?.avatar}
                        name={senderName}
                        sizeClassName="w-8 h-8"
                        textClassName="text-xs"
                      />
                    )}

                    <div
                      className={`px-4 py-2 rounded-2xl break-words ${
                        isOwner
                          ? status === "failed"
                            ? "bg-red-500/85 text-white rounded-br-sm"
                            : status === "sending"
                            ? "bg-primary/70 text-primary-text rounded-br-sm"
                            : "bg-primary text-primary-text rounded-br-sm"
                          : "bg-background-click text-text rounded-bl-sm"
                      }`}
                    >
                      {m.text}
                    </div>
                  </div>

                  {status === "sent" && timeLabel && (
                    <span
                      className={`text-xs text-muted-text overflow-hidden max-h-0 opacity-0 group-hover:max-h-5 group-hover:mt-1 group-hover:opacity-100 transition-all duration-150 ${
                        isOwner ? "text-right" : "text-left ml-10"
                      }`}
                    >
                      {timeLabel}
                    </span>
                  )}

                  {(status === "sending" ||
                    status === "failed" ||
                    (status === "sent" && isLastOwnSent)) && (
                    <div
                      className={`flex items-center gap-2 mt-1 text-xs ${
                        isOwner ? "justify-end" : "justify-start ml-10"
                      }`}
                    >
                      {status === "sending" && (
                        <span className="text-muted-text">Đang gửi...</span>
                      )}

                      {status === "failed" && (
                        <>
                          <span className="text-red-500">{t("chat.failed")}</span>
                          <button
                            type="button"
                            onClick={() => handleRetry(m)}
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>{t("chat.retry")}</span>
                          </button>
                        </>
                      )}

                      {status === "sent" && isLastOwnSent && (
                        <span className="text-muted-text">
                          {seenCount > 0
                            ? isGroupChat
                              ? `${t("chat.seen")} (${seenCount})`
                              : t("chat.seen")
                            : t("chat.delivered")}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        {typingUsers.length > 0 && (
          <div className="flex justify-start mb-3">
            <div className="flex items-end gap-2">
              <UserAvatar
                src={
                  members.find(
                    (member) =>
                      Number(member.userId) === Number(typingUsers[0].userId)
                  )?.avatar
                }
                name={typingUsers[0].displayName}
                sizeClassName="w-8 h-8"
                textClassName="text-xs"
              />
              <div
                aria-label="Đang nhập tin nhắn"
                className="px-4 py-3 rounded-2xl rounded-bl-sm bg-background-click flex items-center gap-1"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-muted-text animate-bounce [animation-delay:-0.2s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-muted-text animate-bounce [animation-delay:-0.1s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-muted-text animate-bounce" />
              </div>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="p-3 border-t border-border flex flex-col gap-1.5">
        <div className="flex gap-2">
          <input
            value={message}
            placeholder={t("chat.placeholder")}
            onChange={(e) => handleInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleSend();
              }
            }}
            className="w-full px-3 py-2 rounded-md border border-border bg-surface text-text placeholder:text-muted-text text-base sm:text-sm outline-none"
          />
          {message.trim() && (
            <button
              type="button"
              disabled={!message.trim()}
              onClick={handleSend}
              aria-label={t("chat.send")}
              className="p-2 rounded-full transition-colors disabled:opacity-50"
            >
              <Send size={20} className="text-primary" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}