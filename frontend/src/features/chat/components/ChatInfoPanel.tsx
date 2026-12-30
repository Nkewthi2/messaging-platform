import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  ChevronRight,
  Image as ImageIcon,
  Pencil,
  Search,
  Tag,
  Trash2,
  Users,
  X,
} from "lucide-react";
import AvatarCropModal from "../../../components/AvatarCropModal";
import UserAvatar from "../../../components/UserAvatar";
import { t } from "../../../i18n";
import { searchMessagesInConversation } from "../services/chat.service";
import {
  renameConversation,
  updateConversationAvatar,
  updateConversationEmoji,
  updateMemberNickname,
} from "../services/conversation.service";
import type { Conversation } from "../types/Conversation";
import type { Message } from "../types/Message";
import EmojiPicker from "./EmojiPicker";

const DEFAULT_QUICK_EMOJI = "👍";
const QUICK_EMOJI_PRESETS = ["👍", "❤️", "😂", "🔥", "🎉", "👏", "😮", "😢", "🙏", "💯"] as const;
const INVISIBLE_NAME_RE =
  /[\u0000-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u2800\u3164\uFEFF\uFFA0]+/g;

const highlightSearchText = (text: string, query: string) => {
  const trimmed = query.trim();
  if (!trimmed) return text;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(${escaped})`, "gi");
  return text.split(regex).map((part, idx) =>
    part.toLowerCase() === trimmed.toLowerCase() ? (
      <mark
        key={idx}
        className="bg-primary/20 text-text font-semibold rounded px-0.5"
      >
        {part}
      </mark>
    ) : (
      part
    )
  );
};

const formatSearchTime = (iso?: string) => {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (isSameDay) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return date.toLocaleDateString([], {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
};

type Props = {
  conversation: Conversation;
  currentUserId?: number | null;
  onCloseMobile?: () => void;
  onConversationUpdated: (conversation: Conversation) => void;
  onSelectSearchMessage?: (message: Message) => void;
};

const MAX_AVATAR_FILE_SIZE = 5 * 1024 * 1024;

export default function ChatInfoPanel({
  conversation,
  currentUserId,
  onCloseMobile,
  onConversationUpdated,
  onSelectSearchMessage,
}: Props) {
  const isDraft = Boolean(conversation.isDraft);
  const members = conversation.members ?? [];
  const isGroup = conversation.type === "GROUP" || members.length > 2;

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isRenameModalOpen, setIsRenameModalOpen] = useState(false);
  const [nameInput, setNameInput] = useState(conversation.name ?? "");
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const [cropSource, setCropSource] = useState<string | null>(null);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Message[]>([]);
  const [searching, setSearching] = useState(false);

  const [isEmojiModalOpen, setIsEmojiModalOpen] = useState(false);
  const [savingEmoji, setSavingEmoji] = useState(false);
  const [emojiError, setEmojiError] = useState<string | null>(null);

  const [isNicknameModalOpen, setIsNicknameModalOpen] = useState(false);
  const [editingNicknameUserId, setEditingNicknameUserId] = useState<number | null>(null);
  const [nicknameInput, setNicknameInput] = useState("");
  const [savingNickname, setSavingNickname] = useState(false);
  const [nicknameError, setNicknameError] = useState<string | null>(null);

  const currentQuickEmoji = conversation.quickEmoji?.trim() || DEFAULT_QUICK_EMOJI;

  useEffect(() => {
    setIsRenameModalOpen(false);
    setIsAvatarModalOpen(false);
    setIsSearchModalOpen(false);
    setIsEmojiModalOpen(false);
    setIsNicknameModalOpen(false);
    setEditingNicknameUserId(null);
    setNicknameInput("");
    setNicknameError(null);
    setSearchQuery("");
    setSearchResults([]);
    setSearching(false);
    setNameInput(conversation.name ?? "");
    setNameError(null);
    setAvatarError(null);
    setEmojiError(null);
    setCropSource(null);
  }, [conversation.id, conversation.name]);

  useEffect(() => {
    if (!isSearchModalOpen || isDraft) return;
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      searchMessagesInConversation(conversation.id, trimmed)
        .then((results) => {
          if (!cancelled) {
            setSearchResults(results);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSearchResults([]);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setSearching(false);
          }
        });
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isSearchModalOpen, isDraft, conversation.id, searchQuery]);

  const openRenameModal = () => {
    setNameInput(conversation.name ?? "");
    setNameError(null);
    setIsRenameModalOpen(true);
  };

  const openAvatarModal = () => {
    setAvatarError(null);
    setIsAvatarModalOpen(true);
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingName) return;

    const trimmed = nameInput.trim();
    if (!trimmed) {
      setNameError(t("chat.conversationNameEmpty"));
      return;
    }

    if (trimmed === (conversation.name ?? "").trim()) {
      setIsRenameModalOpen(false);
      return;
    }

    setNameError(null);

    if (isDraft) {
      onConversationUpdated({
        ...conversation,
        name: trimmed,
        draftCustomName: trimmed,
      });
      setIsRenameModalOpen(false);
      return;
    }

    setSavingName(true);
    try {
      const updated = await renameConversation(
        conversation.id,
        trimmed,
        currentUserId
      );
      onConversationUpdated(updated);
      setIsRenameModalOpen(false);
    } catch {
      setNameError(t("common.error"));
    } finally {
      setSavingName(false);
    }
  };

  const handlePickAvatar = () => {
    if (isDraft || savingAvatar) return;
    setAvatarError(null);
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/") || file.size > MAX_AVATAR_FILE_SIZE) {
      setAvatarError(t("chat.avatarFileInvalid"));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCropSource(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmAvatar = async (croppedDataUrl: string) => {
    setCropSource(null);
    if (isDraft || savingAvatar) return;

    setSavingAvatar(true);
    setAvatarError(null);
    try {
      const updated = await updateConversationAvatar(
        conversation.id,
        croppedDataUrl,
        currentUserId
      );
      onConversationUpdated(updated);
      setIsAvatarModalOpen(false);
    } catch {
      setAvatarError(t("common.error"));
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (isDraft || savingAvatar || !conversation.customAvatar) return;

    setSavingAvatar(true);
    setAvatarError(null);
    try {
      const updated = await updateConversationAvatar(
        conversation.id,
        null,
        currentUserId
      );
      onConversationUpdated(updated);
      setIsAvatarModalOpen(false);
    } catch {
      setAvatarError(t("common.error"));
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleSelectQuickEmoji = async (emoji: string) => {
    if (savingEmoji) return;
    const trimmed = emoji.trim();
    if (!trimmed) return;

    if (isDraft) {
      onConversationUpdated({
        ...conversation,
        quickEmoji: trimmed,
      });
      setIsEmojiModalOpen(false);
      return;
    }

    setSavingEmoji(true);
    setEmojiError(null);
    try {
      const updated = await updateConversationEmoji(
        conversation.id,
        trimmed,
        currentUserId
      );
      onConversationUpdated(updated);
      setIsEmojiModalOpen(false);
    } catch {
      setEmojiError(t("common.error"));
    } finally {
      setSavingEmoji(false);
    }
  };

  const handleSaveNickname = async (targetUserId: number) => {
    if (savingNickname || isDraft) return;
    setNicknameError(null);

    const raw = nicknameInput;
    let payload: string | null = null;
    if (raw.length > 0) {
      const cleaned = raw.replace(INVISIBLE_NAME_RE, "").trim();
      if (!cleaned) {
        setNicknameError(t("chat.nicknameInvalid"));
        return;
      }
      payload = cleaned;
    }

    setSavingNickname(true);
    try {
      const updated = await updateMemberNickname(
        conversation.id,
        targetUserId,
        payload,
        currentUserId
      );
      onConversationUpdated(updated);
      setEditingNicknameUserId(null);
      setNicknameInput("");
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      setNicknameError(
        typeof msg === "string" && msg.trim() ? msg : t("common.error")
      );
    } finally {
      setSavingNickname(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-surface">
      <div className="p-3 sm:p-4 border-b border-border flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text truncate">
          {t("chat.info")}
        </h2>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            title={t("common.close")}
            aria-label={t("common.close")}
            className="md:hidden p-1.5 rounded-md text-muted-text hover:text-text hover:bg-background transition-colors flex-none"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        <div className="flex flex-col items-center text-center pt-1">
          <UserAvatar
            src={conversation.avatar}
            name={conversation.name}
            sizeClassName="w-20 h-20"
            textClassName="text-2xl"
          />

          <h3 className="mt-3 text-base font-semibold text-text break-words max-w-full">
            {conversation.name}
          </h3>
          <p className="text-xs text-muted-text mt-0.5">
            {isGroup
              ? `${t("chat.typeGroup")} · ${t("chat.memberCount", {
                  count: String(members.length),
                })}`
              : t("chat.typePrivate")}
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />

        <section className="space-y-1.5 pt-3 border-t border-border">
          <h4 className="px-2 text-xs font-semibold uppercase tracking-wide text-muted-text">
            {t("chat.customize")}
          </h4>
          <nav className="flex flex-col gap-1" aria-label={t("chat.customize")}>
            <button
              type="button"
              onClick={openRenameModal}
              className="w-full flex items-center justify-between gap-3 px-2.5 py-2.5 rounded-lg text-sm text-text hover:bg-background transition-colors text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-full bg-background flex items-center justify-center flex-none text-muted-text">
                  <Pencil className="w-4 h-4" />
                </span>
                <span className="font-medium truncate">
                  {t("chat.renameConversation")}
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-muted-text flex-none" />
            </button>

            {isGroup && (
              <button
                type="button"
                onClick={openAvatarModal}
                className="w-full flex items-center justify-between gap-3 px-2.5 py-2.5 rounded-lg text-sm text-text hover:bg-background transition-colors text-left"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-full bg-background flex items-center justify-center flex-none text-muted-text">
                    <ImageIcon className="w-4 h-4" />
                  </span>
                  <span className="font-medium truncate">
                    {t("chat.changeAvatar")}
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-muted-text flex-none" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setEmojiError(null);
                setIsEmojiModalOpen(true);
              }}
              className="w-full flex items-center justify-between gap-3 px-2.5 py-2.5 rounded-lg text-sm text-text hover:bg-background transition-colors text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-full bg-background flex items-center justify-center flex-none text-base leading-none">
                  {currentQuickEmoji}
                </span>
                <span className="font-medium truncate">
                  {t("chat.changeQuickEmoji")}
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-muted-text flex-none" />
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingNicknameUserId(null);
                setNicknameInput("");
                setNicknameError(null);
                setIsNicknameModalOpen(true);
              }}
              className="w-full flex items-center justify-between gap-3 px-2.5 py-2.5 rounded-lg text-sm text-text hover:bg-background transition-colors text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-full bg-background flex items-center justify-center flex-none text-muted-text">
                  <Tag className="w-4 h-4" />
                </span>
                <span className="font-medium truncate">
                  {t("chat.editNicknames")}
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-muted-text flex-none" />
            </button>

            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSearchResults([]);
                setIsSearchModalOpen(true);
              }}
              className="w-full flex items-center justify-between gap-3 px-2.5 py-2.5 rounded-lg text-sm text-text hover:bg-background transition-colors text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-full bg-background flex items-center justify-center flex-none text-muted-text">
                  <Search className="w-4 h-4" />
                </span>
                <span className="font-medium truncate">
                  {t("chat.searchInConversation")}
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-muted-text flex-none" />
            </button>
          </nav>
        </section>

        {members.length > 0 && (
          <section className="space-y-2 pt-3 border-t border-border">
            <div className="px-2 flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-text flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                <span>{t("chat.members")}</span>
              </h4>
              <span className="text-xs text-muted-text">{members.length}</span>
            </div>
            <ul className="space-y-1">
              {members.map((member) => {
                const realName = member.displayName || member.username;
                const shownName = member.nickname || realName;
                return (
                  <li
                    key={member.userId}
                    className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg"
                  >
                    <UserAvatar
                      src={member.avatar}
                      name={shownName}
                      sizeClassName="w-8 h-8"
                      textClassName="text-xs"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-text truncate">
                        {shownName}
                      </div>
                      <div className="text-xs text-muted-text truncate">
                        {member.nickname
                          ? `${realName} · @${member.username}`
                          : member.username
                          ? `@${member.username}`
                          : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>

      {/* Rename Popup Modal */}
      {isRenameModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !savingName && setIsRenameModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-border bg-surface p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-text">
                {t("chat.renameConversation")}
              </h3>
              <button
                type="button"
                disabled={savingName}
                onClick={() => setIsRenameModalOpen(false)}
                aria-label={t("common.close")}
                className="p-1 rounded-md text-muted-text hover:bg-background"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRenameSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="popup-rename-input"
                  className="block text-xs font-medium text-muted-text mb-1.5"
                >
                  {t("chat.conversationName")}
                </label>
                <input
                  id="popup-rename-input"
                  type="text"
                  maxLength={100}
                  autoFocus
                  value={nameInput}
                  onChange={(e) => {
                    setNameInput(e.target.value);
                    if (nameError) setNameError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape" && !savingName) {
                      setIsRenameModalOpen(false);
                    }
                  }}
                  placeholder={t("chat.conversationNamePlaceholder")}
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-text placeholder:text-muted-text text-sm outline-none focus:border-primary"
                />
                {nameError && (
                  <p className="text-xs text-red-500 mt-1.5">{nameError}</p>
                )}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={savingName}
                  onClick={() => setIsRenameModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-border text-sm text-text hover:bg-background transition-colors disabled:opacity-50"
                >
                  {t("common.cancel")}
                </button>
                <button
                  type="submit"
                  disabled={savingName || !nameInput.trim()}
                  className="px-4 py-2 rounded-lg bg-primary text-primary-text text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
                >
                  {savingName ? t("common.loading") : t("common.save")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Avatar Popup Modal */}
      {isGroup && isAvatarModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !savingAvatar && setIsAvatarModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-border bg-surface p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-text">
                {t("chat.changeAvatar")}
              </h3>
              <button
                type="button"
                disabled={savingAvatar}
                onClick={() => setIsAvatarModalOpen(false)}
                aria-label={t("common.close")}
                className="p-1 rounded-md text-muted-text hover:bg-background"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col items-center gap-4">
              <UserAvatar
                src={conversation.avatar}
                name={conversation.name}
                sizeClassName="w-24 h-24"
                textClassName="text-3xl"
              />

              {isDraft ? (
                <p className="text-xs text-muted-text text-center">
                  {t("chat.avatarDraftHint")}
                </p>
              ) : (
                <div className="w-full flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={savingAvatar}
                    onClick={handlePickAvatar}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-primary-text text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
                  >
                    <Camera className="w-4 h-4" />
                    <span>
                      {savingAvatar
                        ? t("common.loading")
                        : t("chat.chooseNewAvatar")}
                    </span>
                  </button>

                  {conversation.customAvatar && (
                    <button
                      type="button"
                      disabled={savingAvatar}
                      onClick={handleRemoveAvatar}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-border text-sm text-red-500 hover:bg-red-500/10 transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>{t("chat.removeAvatar")}</span>
                    </button>
                  )}
                </div>
              )}

              {avatarError && (
                <p className="text-xs text-red-500 text-center">{avatarError}</p>
              )}

              <div className="w-full flex justify-end pt-1">
                <button
                  type="button"
                  disabled={savingAvatar}
                  onClick={() => setIsAvatarModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-border text-sm text-text hover:bg-background transition-colors disabled:opacity-50"
                >
                  {t("common.close")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Search In Conversation Popup Modal */}
      {isSearchModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setIsSearchModalOpen(false)}
        >
          <div
            className="w-full max-w-md max-h-[82dvh] flex flex-col rounded-2xl border border-border bg-surface p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3 flex-none">
              <h3 className="text-base font-semibold text-text">
                {t("chat.searchInConversation")}
              </h3>
              <button
                type="button"
                onClick={() => setIsSearchModalOpen(false)}
                aria-label={t("common.close")}
                className="p-1 rounded-md text-muted-text hover:bg-background"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isDraft ? (
              <p className="text-sm text-muted-text text-center py-8">
                {t("chat.searchInConversationDraftHint")}
              </p>
            ) : (
              <>
                <div className="relative mb-3 flex-none">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-text" />
                  <input
                    type="search"
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        setIsSearchModalOpen(false);
                      }
                    }}
                    placeholder={t("chat.searchInConversationPlaceholder")}
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-border bg-background text-text placeholder:text-muted-text text-sm outline-none focus:border-primary"
                  />
                </div>

                {searchQuery.trim() && !searching && searchResults.length > 0 && (
                  <div className="text-xs text-muted-text mb-2 px-1 flex-none">
                    {t("chat.searchInConversationCount", {
                      count: String(searchResults.length),
                    })}
                  </div>
                )}

                <div className="flex-1 min-h-0 overflow-y-auto -mx-1 px-1 space-y-1">
                  {!searchQuery.trim() ? (
                    <p className="text-sm text-muted-text text-center py-8">
                      {t("chat.searchInConversationPrompt")}
                    </p>
                  ) : searching ? (
                    <p className="text-sm text-muted-text text-center py-8">
                      {t("common.loading")}
                    </p>
                  ) : searchResults.length === 0 ? (
                    <p className="text-sm text-muted-text text-center py-8">
                      {t("chat.searchInConversationEmpty")}
                    </p>
                  ) : (
                    searchResults.map((msg) => {
                      const sender = members.find(
                        (m) => Number(m.userId) === Number(msg.senderId)
                      );
                      const senderName =
                        sender?.nickname ||
                        sender?.displayName ||
                        sender?.username ||
                        "";
                      return (
                        <button
                          key={msg.id}
                          type="button"
                          onClick={() => {
                            setIsSearchModalOpen(false);
                            onSelectSearchMessage?.(msg);
                          }}
                          className="w-full flex items-start gap-2.5 p-2.5 rounded-lg hover:bg-background transition-colors text-left"
                        >
                          <UserAvatar
                            src={sender?.avatar}
                            name={senderName}
                            sizeClassName="w-8 h-8"
                            textClassName="text-xs"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-text truncate">
                                {senderName}
                              </span>
                              <span className="text-[11px] text-muted-text flex-none">
                                {formatSearchTime(msg.createdAt)}
                              </span>
                            </div>
                            <p className="text-sm text-muted-text line-clamp-2 break-words [overflow-wrap:anywhere] mt-0.5">
                              {highlightSearchText(msg.text, searchQuery)}
                            </p>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Nicknames Modal */}
      {isNicknameModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !savingNickname && setIsNicknameModalOpen(false)}
        >
          <div
            className="w-full max-w-sm max-h-[82dvh] flex flex-col rounded-2xl border border-border bg-surface p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3 flex-none">
              <h3 className="text-base font-semibold text-text">
                {t("chat.editNicknames")}
              </h3>
              <button
                type="button"
                disabled={savingNickname}
                onClick={() => setIsNicknameModalOpen(false)}
                aria-label={t("common.close")}
                className="p-1 rounded-md text-muted-text hover:bg-background"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isDraft ? (
              <p className="text-sm text-muted-text text-center py-6">
                {t("chat.nicknameDraftHint")}
              </p>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto -mx-1 px-1 space-y-1.5">
                {members.map((member) => {
                  const isSelf =
                    currentUserId != null &&
                    Number(member.userId) === Number(currentUserId);
                  const realName = member.displayName || member.username;
                  const isEditing = editingNicknameUserId === member.userId;

                  return (
                    <div
                      key={member.userId}
                      className="flex items-center gap-2.5 p-2 rounded-lg hover:bg-background transition-colors"
                    >
                      <UserAvatar
                        src={member.avatar}
                        name={member.nickname || realName}
                        sizeClassName="w-9 h-9"
                        textClassName="text-xs"
                      />

                      {isEditing ? (
                        <form
                          className="flex-1 min-w-0 flex items-center gap-1.5"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleSaveNickname(member.userId);
                          }}
                        >
                          <input
                            type="text"
                            maxLength={100}
                            autoFocus
                            value={nicknameInput}
                            onChange={(e) => {
                              setNicknameInput(e.target.value);
                              if (nicknameError) setNicknameError(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Escape" && !savingNickname) {
                                setEditingNicknameUserId(null);
                                setNicknameError(null);
                              }
                            }}
                            placeholder={realName}
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md border border-border bg-surface text-text placeholder:text-muted-text text-sm outline-none focus:border-primary"
                          />
                          <button
                            type="submit"
                            disabled={savingNickname}
                            title={t("common.save")}
                            aria-label={t("common.save")}
                            className="p-1.5 rounded-md bg-primary text-primary-text disabled:opacity-50 flex-none"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={savingNickname}
                            onClick={() => {
                              setEditingNicknameUserId(null);
                              setNicknameError(null);
                            }}
                            title={t("common.cancel")}
                            aria-label={t("common.cancel")}
                            className="p-1.5 rounded-md border border-border text-muted-text hover:text-text flex-none"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNicknameUserId(member.userId);
                            setNicknameInput(member.nickname ?? "");
                            setNicknameError(null);
                          }}
                          className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-text truncate">
                              {member.nickname || realName}
                              {isSelf ? ` (${t("chat.you")})` : ""}
                            </div>
                            <div className="text-xs text-muted-text truncate">
                              {member.nickname
                                ? realName
                                : t("chat.setNickname")}
                            </div>
                          </div>
                          <Pencil className="w-4 h-4 text-muted-text flex-none" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {nicknameError && (
              <p className="text-xs text-red-500 mt-2">{nicknameError}</p>
            )}
          </div>
        </div>
      )}

      {/* Quick Emoji Picker Modal (pre-mounted & hidden for instant open) */}
      <div
        className={
          isEmojiModalOpen
            ? "fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
            : "hidden"
        }
        onClick={() => !savingEmoji && setIsEmojiModalOpen(false)}
      >
        <div
          className="w-full max-w-sm rounded-2xl border border-border bg-surface p-4 shadow-xl flex flex-col gap-3 max-h-[90dvh]"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-text">
              {t("chat.changeQuickEmoji")}
            </h3>
            <button
              type="button"
              disabled={savingEmoji}
              onClick={() => setIsEmojiModalOpen(false)}
              aria-label={t("common.close")}
              className="p-1 rounded-md text-muted-text hover:bg-background"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <p className="text-xs text-muted-text">
            {t("chat.quickEmojiHint")}
          </p>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_EMOJI_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={savingEmoji}
                onClick={() => void handleSelectQuickEmoji(preset)}
                className={`w-9 h-9 rounded-full flex items-center justify-center text-lg transition-transform hover:scale-110 ${
                  currentQuickEmoji === preset
                    ? "bg-primary/15 ring-1 ring-primary"
                    : "bg-background hover:bg-background-click"
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          {emojiError && (
            <p className="text-xs text-red-500">{emojiError}</p>
          )}

          <div className="overflow-auto rounded-xl flex justify-center">
            <EmojiPicker onSelect={(emoji) => void handleSelectQuickEmoji(emoji)} />
          </div>
        </div>
      </div>

      <AvatarCropModal
        imageSrc={cropSource}
        onCancel={() => setCropSource(null)}
        onConfirm={handleConfirmAvatar}
      />
    </div>
  );
}
