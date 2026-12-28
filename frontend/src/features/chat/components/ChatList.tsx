import { useEffect, useMemo, useState } from "react";
import { t } from "../../../i18n";
import { AlertCircle, Plus, RotateCcw, Search } from "lucide-react";
import { useConversation } from "../hooks/useConversaton";
import { usePresence } from "../hooks/usePresence";
import type { Conversation } from "../types/Conversation";
import NewConversationModal from "./NewConversationModal";
import UserAvatar from "../../../components/UserAvatar";

type Props = {
  currentUserId?: number | null;
  refreshKey?: number;
  selectedConversation?: Conversation | null;
  onSelect?: (conversation: Conversation) => void;
  onSelectedConversationUpdated?: (conversation: Conversation) => void;
};

const formatShortTime = (iso?: string | null) => {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

export default function ChatList({
  currentUserId,
  refreshKey = 0,
  selectedConversation,
  onSelect,
  onSelectedConversationUpdated,
}: Props) {
  const {
    conversations,
    typingByConversation,
    isLoading,
    error,
    reload,
    upsertConversation,
  } = useConversation(currentUserId, refreshKey);
  const [searchQuery, setSearchQuery] = useState("");
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);

  const peerUserIds = useMemo(() => {
    const ids: number[] = [];
    for (const c of conversations) {
      for (const m of c.members ?? []) {
        if (currentUserId == null || Number(m.userId) !== Number(currentUserId)) {
          ids.push(Number(m.userId));
        }
      }
    }
    return ids;
  }, [conversations, currentUserId]);

  const presenceByUserId = usePresence(peerUserIds);

  useEffect(() => {
    if (!selectedConversation) return;
    const latest = conversations.find((c) => c.id === selectedConversation.id);
    if (!latest) return;

    const membersChanged =
      latest.members.length !== selectedConversation.members.length ||
      latest.members.some((m, idx) => {
        const prev = selectedConversation.members[idx];
        return (
          !prev ||
          Number(prev.userId) !== Number(m.userId) ||
          prev.avatar !== m.avatar ||
          prev.displayName !== m.displayName
        );
      });

    if (
      latest.name !== selectedConversation.name ||
      latest.avatar !== selectedConversation.avatar ||
      membersChanged
    ) {
      onSelectedConversationUpdated?.(latest);
    }
  }, [conversations, selectedConversation, onSelectedConversationUpdated]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredConversations = normalizedQuery
    ? conversations.filter((c) =>
        (c.name ?? "").toLowerCase().includes(normalizedQuery)
      )
    : conversations;

  const handleConversationCreated = (conversation: Conversation) => {
    if (!conversation.isDraft) {
      upsertConversation(conversation);
    }
    onSelect?.(conversation);
  };

  const displayedConversations =
    selectedConversation?.isDraft &&
    !filteredConversations.some((c) => c.id === selectedConversation.id)
      ? [selectedConversation, ...filteredConversations]
      : filteredConversations;

  return (
    <div className="p-2">
      <div className="flex items-center justify-between p-3">
        <h2 className="text-lg font-semibold text-text">
          {t("nav.contacts")}
        </h2>
        <button
          type="button"
          onClick={() => setIsNewModalOpen(true)}
          title={t("chat.newConversation")}
          aria-label={t("chat.newConversation")}
          className="p-1.5 rounded-md border border-border text-text hover:bg-background transition-colors"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      <div className="mb-3">
        <div className="relative">
          <Search
            className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-text"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t("chat.search")}
            aria-label="Search conversations"
            className="w-full pl-10 pr-3 py-2 rounded-md bg-surface border border-border text-text placeholder:text-muted-text outline-none"
          />
        </div>
      </div>

      <div className="flex flex-col">
        {isLoading && displayedConversations.length === 0 ? (
          <div className="flex flex-col gap-2 p-2" aria-busy="true">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="flex items-center gap-3 p-3 rounded-md animate-pulse"
              >
                <div className="w-10 h-10 rounded-full bg-background-click flex-none" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-2/3 rounded bg-background-click" />
                  <div className="h-3 w-1/2 rounded bg-background-click" />
                </div>
              </div>
            ))}
          </div>
        ) : error && displayedConversations.length === 0 ? (
          <div className="p-4 text-center flex flex-col items-center gap-3">
            <AlertCircle className="w-8 h-8 text-red-500" />
            <p className="text-sm text-muted-text">
              {t("chat.loadConversationsError")}
            </p>
            <button
              type="button"
              onClick={reload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary text-primary-text text-sm font-medium hover:opacity-90 transition-opacity"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{t("chat.retry")}</span>
            </button>
          </div>
        ) : displayedConversations.length === 0 ? (
          <div className="p-3 text-sm text-muted-text">
            {t("chat.empty")}
          </div>
        ) : (
          displayedConversations.map((c) => {
            const isSelected = selectedConversation?.id === c.id;
            const timeLabel = formatShortTime(c.lastMessageAt);
            const typingList = typingByConversation[c.id] ?? [];
            const isTyping = typingList.length > 0;
            const preview = c.lastMessageText
              ? c.lastMessageText
              : c.lastMessageId
              ? `Message #${c.lastMessageId}`
              : t("chat.start");

            const otherMembers = (c.members ?? []).filter(
              (m) =>
                currentUserId == null ||
                Number(m.userId) !== Number(currentUserId)
            );
            const isOnline = otherMembers.some(
              (m) => presenceByUserId[Number(m.userId)]?.online
            );

            return (
              <div
                key={c.id}
                onClick={() => onSelect?.(c)}
                className={`p-3 rounded-md cursor-pointer transition-colors ${
                  isSelected
                    ? "bg-background-click"
                    : "hover:bg-background"
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="relative flex-none">
                    <UserAvatar
                      src={c.avatar}
                      name={c.name}
                      sizeClassName="w-10 h-10"
                    />
                    {isOnline && (
                      <span
                        title={t("status.online")}
                        aria-label={t("status.online")}
                        className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-surface"
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-text truncate">
                        {c.name}
                      </div>
                      {timeLabel && (
                        <span className="text-xs text-muted-text flex-none">
                          {timeLabel}
                        </span>
                      )}
                    </div>

                    {isTyping ? (
                      <div
                        aria-label="Đang nhập tin nhắn"
                        className="flex items-center gap-1 h-5"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce [animation-delay:-0.2s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce [animation-delay:-0.1s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce" />
                      </div>
                    ) : (
                      <div className="text-sm text-muted-text truncate">
                        {preview}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <NewConversationModal
        isOpen={isNewModalOpen}
        currentUserId={currentUserId}
        existingConversations={conversations}
        onClose={() => setIsNewModalOpen(false)}
        onCreated={handleConversationCreated}
      />
    </div>
  );
}