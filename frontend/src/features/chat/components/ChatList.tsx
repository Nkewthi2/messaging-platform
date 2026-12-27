import { useState } from "react";
import { t } from "../../../i18n";
import { Plus, Search } from "lucide-react";
import { useConversation } from "../hooks/useConversaton";
import type { Conversation } from "../types/Conversation";
import NewConversationModal from "./NewConversationModal";

type Props = {
  currentUserId?: number | null;
  selectedConversation?: Conversation | null;
  onSelect?: (conversation: Conversation) => void;
};

const formatShortTime = (iso?: string | null) => {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

export default function ChatList({
  currentUserId,
  selectedConversation,
  onSelect,
}: Props) {
  const { conversations, upsertConversation } = useConversation(currentUserId);
  const [searchQuery, setSearchQuery] = useState("");
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredConversations = normalizedQuery
    ? conversations.filter((c) =>
        (c.name ?? "").toLowerCase().includes(normalizedQuery)
      )
    : conversations;

  const handleConversationCreated = (conversation: Conversation) => {
    upsertConversation(conversation);
    onSelect?.(conversation);
  };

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
        {filteredConversations.length === 0 ? (
          <div className="p-3 text-sm text-muted-text">
            {t("chat.empty")}
          </div>
        ) : (
          filteredConversations.map((c) => {
            const isSelected = selectedConversation?.id === c.id;
            const timeLabel = formatShortTime(c.lastMessageAt);
            const preview = c.lastMessageText
              ? c.lastMessageText
              : c.lastMessageId
              ? `Message #${c.lastMessageId}`
              : t("chat.start");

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
                  <img
                    src={c.avatar || `https://i.pravatar.cc/40?u=${c.id}`}
                    alt="avatar"
                    className="w-10 h-10 rounded-full object-cover flex-none"
                  />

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

                    <div className="text-sm text-muted-text truncate">
                      {preview}
                    </div>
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
        onClose={() => setIsNewModalOpen(false)}
        onCreated={handleConversationCreated}
      />
    </div>
  );
}