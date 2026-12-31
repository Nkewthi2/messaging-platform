import { useCallback, useEffect, useRef, useState } from "react";
import { Search, X, Check } from "lucide-react";
import { t } from "../../../i18n";
import { searchUsers } from "../services/conversation.service";
import type { UserSearchResult } from "../api";
import type { Conversation } from "../types/Conversation";
import UserAvatar from "../../../components/UserAvatar";

const USERS_PAGE_SIZE = 15;

type Props = {
  isOpen: boolean;
  currentUserId?: number | null;
  existingConversations?: Conversation[];
  onClose: () => void;
  onCreated: (conversation: Conversation) => void;
};

export default function NewConversationModal({
  isOpen,
  currentUserId,
  existingConversations = [],
  onClose,
  onCreated,
}: Props) {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<UserSearchResult[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [selectedUsers, setSelectedUsers] = useState<UserSearchResult[]>([]);
  const [groupName, setGroupName] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const listRef = useRef<HTMLDivElement | null>(null);
  const loadingMoreRef = useRef(false);
  const activeQueryRef = useRef(query);
  activeQueryRef.current = query;

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    setLoading(true);
    setLoadingMore(false);
    loadingMoreRef.current = false;
    setError(null);
    setPage(0);
    setHasMore(false);
    if (listRef.current) {
      listRef.current.scrollTop = 0;
    }

    const timer = setTimeout(() => {
      searchUsers(query, { page: 0, size: USERS_PAGE_SIZE })
        .then((res) => {
          if (!cancelled) {
            setUsers(res.users);
            setHasMore(res.hasMore);
            setPage(res.page);
          }
        })
        .catch(() => {
          if (!cancelled) setError(t("common.error"));
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, query]);

  const loadMoreUsers = useCallback(() => {
    if (!isOpen || loading || !hasMore || loadingMoreRef.current) return;

    const targetQuery = activeQueryRef.current;
    const nextPage = page + 1;
    loadingMoreRef.current = true;
    setLoadingMore(true);

    searchUsers(targetQuery, { page: nextPage, size: USERS_PAGE_SIZE })
      .then((res) => {
        if (activeQueryRef.current !== targetQuery) return;
        setUsers((prev) => {
          const existingIds = new Set(prev.map((u) => u.id));
          const uniqueNext = res.users.filter((u) => !existingIds.has(u.id));
          return uniqueNext.length > 0 ? [...prev, ...uniqueNext] : prev;
        });
        setHasMore(res.hasMore);
        setPage(res.page);
      })
      .catch(() => {
        if (activeQueryRef.current === targetQuery) {
          setError(t("common.error"));
        }
      })
      .finally(() => {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      });
  }, [isOpen, loading, hasMore, page]);

  const handleListScroll = () => {
    const el = listRef.current;
    if (!el || loading || !hasMore || loadingMoreRef.current) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 80) {
      loadMoreUsers();
    }
  };

  if (!isOpen) return null;

  const isGroup = selectedUsers.length > 1;

  const toggleUser = (user: UserSearchResult) => {
    setError(null);
    setSelectedUsers((prev) =>
      prev.some((u) => u.id === user.id)
        ? prev.filter((u) => u.id !== user.id)
        : [...prev, user]
    );
  };

  const resetAndClose = () => {
    setQuery("");
    setSelectedUsers([]);
    setGroupName("");
    setError(null);
    onClose();
  };

  const handleCreate = () => {
    if (selectedUsers.length === 0) return;
    setError(null);

    if (!isGroup) {
      const targetUser = selectedUsers[0];
      const alreadyExists = existingConversations.some(
        (c) =>
          !c.isDraft &&
          c.type === "PRIVATE" &&
          c.members.some((m) => Number(m.userId) === Number(targetUser.id))
      );
      if (alreadyExists) {
        setError("Đoạn chat này đã tồn tại.");
        return;
      }
    }

    const customName = isGroup ? groupName.trim() || undefined : undefined;
    const displayName = isGroup
      ? customName ||
        selectedUsers.map((u) => u.displayName || u.username).join(", ")
      : selectedUsers[0].displayName || selectedUsers[0].username;

    const now = new Date().toISOString();
    const draftConversation: Conversation = {
      id: -Date.now(),
      type: isGroup ? "GROUP" : "PRIVATE",
      name: displayName,
      avatar: isGroup ? null : selectedUsers[0].avatar,
      lastMessageId: null,
      lastMessageSenderId: null,
      lastMessageText: null,
      lastMessageAt: null,
      unreadCount: 0,
      lastMessageSeenByUserIds: [],
      createdAt: now,
      ownerId: currentUserId ?? 0,
      members: selectedUsers.map((u) => ({
        userId: u.id,
        username: u.username,
        displayName: u.displayName ?? u.username,
        avatar: u.avatar,
        role: "MEMBER",
        joinedAt: now,
      })),
      isDraft: true,
      draftMemberIds: selectedUsers.map((u) => u.id),
      draftCustomName: customName,
    };

    onCreated(draftConversation);
    resetAndClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={resetAndClose}
    >
      <div
        className="w-full max-w-md h-[min(480px,85dvh)] flex flex-col rounded-xl border border-border bg-surface p-4 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-semibold text-text">
            {t("chat.newConversation")}
          </h3>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label={t("common.close")}
            className="p-1 rounded-md text-muted-text hover:bg-background"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="relative mb-3">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-text" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("common.search")}
            className="w-full pl-9 pr-3 py-2 rounded-md bg-background border border-border text-text placeholder:text-muted-text text-sm outline-none"
          />
        </div>

        {selectedUsers.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-3">
            {selectedUsers.map((u) => (
              <span
                key={u.id}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs bg-blue-500/15 text-text border border-border"
              >
                {u.username}
                <button
                  type="button"
                  onClick={() => toggleUser(u)}
                  className="hover:text-red-500"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        {isGroup && (
          <input
            type="text"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="Nhập tên nhóm (tùy chọn)..."
            className="w-full px-3 py-2 mb-3 rounded-md bg-background border border-border text-text placeholder:text-muted-text text-sm outline-none"
          />
        )}

        <div
          ref={listRef}
          onScroll={handleListScroll}
          className="flex-1 min-h-0 overflow-auto border border-border rounded-md divide-y divide-border"
        >
          {loading ? (
            <div className="h-full flex items-center justify-center p-4 text-center text-sm text-muted-text">
              {t("common.loading")}
            </div>
          ) : users.length === 0 ? (
            <div className="h-full flex items-center justify-center p-4 text-center text-sm text-muted-text">
              {t("chat.empty")}
            </div>
          ) : (
            <>
              {users.map((u) => {
                const selected = selectedUsers.some((s) => s.id === u.id);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => toggleUser(u)}
                    className={`w-full flex items-center justify-between p-2.5 text-left transition-colors ${
                      selected ? "bg-background-click" : "hover:bg-background"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar
                        src={u.avatar}
                        name={u.username}
                        sizeClassName="w-8 h-8"
                        textClassName="text-xs"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-text truncate">
                          {u.username}
                        </div>
                        {u.displayName && u.displayName !== u.username && (
                          <div className="text-xs text-muted-text truncate">
                            {u.displayName}
                          </div>
                        )}
                      </div>
                    </div>
                    {selected && <Check className="w-4 h-4 text-blue-500 flex-none" />}
                  </button>
                );
              })}
              {loadingMore && (
                <div className="p-2.5 text-center text-xs text-muted-text">
                  {t("common.loading")}
                </div>
              )}
            </>
          )}
        </div>

        {error && (
          <div className="mt-2 text-xs text-red-500">{error}</div>
        )}

        <div className="flex justify-end gap-2 mt-4">
          <button
            type="button"
            onClick={resetAndClose}
            className="px-3 py-1.5 rounded-md border border-border text-sm text-text hover:bg-background"
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            disabled={selectedUsers.length === 0}
            onClick={handleCreate}
            className="px-3 py-1.5 rounded-md bg-blue-500 text-white text-sm font-medium disabled:opacity-50"
          >
            {t("chat.newConversation")}
          </button>
        </div>
      </div>
    </div>
  );
}
