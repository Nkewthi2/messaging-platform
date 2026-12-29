import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getLocale, t } from "../../../i18n";
import { useChatMessages } from "../hooks/useChatMessages";
import { usePresence } from "../hooks/usePresence";
import { sendMessage, sendTypingStatus } from "../services/chat.service";
import {
  createConversation,
  renameConversation,
} from "../services/conversation.service";
import { AlertCircle, ArrowLeft, Check, PanelRight, Pencil, Reply, RotateCcw, Send, X } from "lucide-react";
import type { Conversation } from "../types/Conversation";
import type { ConversationType } from "../types/ConversationResponse";
import type { Message } from "../types/Message";
import UserAvatar from "../../../components/UserAvatar";

type Props = {
  owner_id?: number;
  conversation: Conversation;
  isInfoOpen?: boolean;
  jumpToMessage?: { id: string; token: number } | null;
  onToggleInfo?: () => void;
  onBack?: () => void;
  onConversationRenamed?: (conversation: Conversation) => void;
  onDraftPromoted?: (conversation: Conversation) => void;
};

const MESSAGE_GROUP_GAP_MS = 5 * 60 * 1000;
const TIMESTAMP_DIVIDER_GAP_MS = 15 * 60 * 1000;
const SWIPE_REPLY_THRESHOLD = 44;
const SWIPE_REPLY_MAX = 68;

const isSameCalendarDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

const shouldShowTimestampDivider = (prev?: Message, curr?: Message): boolean => {
  if (!curr?.createdAt) return false;
  const currDate = new Date(curr.createdAt);
  if (Number.isNaN(currDate.getTime())) return false;
  if (!prev?.createdAt) return true;
  const prevDate = new Date(prev.createdAt);
  if (Number.isNaN(prevDate.getTime())) return true;
  if (!isSameCalendarDay(prevDate, currDate)) return true;
  return currDate.getTime() - prevDate.getTime() >= TIMESTAMP_DIVIDER_GAP_MS;
};

const formatDividerTimestamp = (iso: string, prevIso?: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const timePart = `${hh}:${mm}`;

  if (isSameCalendarDay(date, now)) {
    return timePart;
  }

  const prevDate = prevIso ? new Date(prevIso) : null;
  const hasValidPrev = Boolean(prevDate && !Number.isNaN(prevDate.getTime()));

  if (hasValidPrev && prevDate && isSameCalendarDay(prevDate, date)) {
    return timePart;
  }

  const locale = getLocale();
  const diffDays = Math.floor(
    (new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() -
      new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()) /
      (24 * 60 * 60 * 1000)
  );

  if (diffDays > 0 && diffDays < 7) {
    const viDays = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
    const enDays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const dayLabel =
      locale === "vi" ? viDays[date.getDay()] : enDays[date.getDay()];
    return `${timePart} ${dayLabel}`;
  }

  const enMonths = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  const dayMonthLabel =
    locale === "vi"
      ? `${date.getDate()} Thg ${date.getMonth() + 1}`
      : `${enMonths[date.getMonth()]} ${date.getDate()}`;

  const sameYearAsNow = date.getFullYear() === now.getFullYear();
  const sameYearAsPrev =
    hasValidPrev && prevDate
      ? prevDate.getFullYear() === date.getFullYear()
      : false;

  if (sameYearAsNow || sameYearAsPrev) {
    return `${timePart} ${dayMonthLabel}`;
  }

  return `${timePart} ${dayMonthLabel}, ${date.getFullYear()}`;
};

const isSameMessageGroup = (a?: Message, b?: Message): boolean => {
  if (!a || !b) return false;
  if (Number(a.senderId) !== Number(b.senderId)) return false;
  if (!a.createdAt || !b.createdAt) return true;
  const ta = Date.parse(a.createdAt);
  const tb = Date.parse(b.createdAt);
  if (Number.isNaN(ta) || Number.isNaN(tb)) return true;
  return Math.abs(tb - ta) <= MESSAGE_GROUP_GAP_MS;
};

const getBubbleRadiusClass = (
  isOwner: boolean,
  sameAsPrev: boolean,
  sameAsNext: boolean
): string => {
  if (isOwner) {
    if (sameAsPrev && sameAsNext) {
      return "rounded-[18px] rounded-tr-[4px] rounded-br-[4px]";
    }
    if (!sameAsPrev && sameAsNext) {
      return "rounded-[18px] rounded-br-[4px]";
    }
    if (sameAsPrev && !sameAsNext) {
      return "rounded-[18px] rounded-tr-[4px]";
    }
    return "rounded-[18px]";
  }

  if (sameAsPrev && sameAsNext) {
    return "rounded-[18px] rounded-tl-[4px] rounded-bl-[4px]";
  }
  if (!sameAsPrev && sameAsNext) {
    return "rounded-[18px] rounded-bl-[4px]";
  }
  if (sameAsPrev && !sameAsNext) {
    return "rounded-[18px] rounded-tl-[4px]";
  }
  return "rounded-[18px]";
};

const formatTime = (iso?: string) => {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

const formatLastSeen = (iso?: string | null) => {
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

export default function ChatPanel({
  owner_id,
  conversation,
  isInfoOpen = false,
  jumpToMessage,
  onToggleInfo,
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
    hasMore,
    isLoadingInitial,
    isLoadingMore,
    initialError,
    loadMoreError,
    lastUpdateReason,
    reloadInitial,
    loadOlderMessages,
    addOptimisticMessage,
    resolveOptimisticMessage,
    markOptimisticStatus,
  } = useChatMessages(conversationId, owner_id, conversation.lastMessageId);

  const [message, setMessage] = useState("");
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [nameInput, setNameInput] = useState(title ?? "");
  const [renaming, setRenaming] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [activeMessageId, setActiveMessageId] = useState<string | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const [pendingJumpId, setPendingJumpId] = useState<string | null>(null);
  const [swipeState, setSwipeState] = useState<{
    id: string;
    offset: number;
  } | null>(null);
  const swipeDragRef = useRef<{
    id: string;
    message: Message;
    isOwner: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    locked: "horizontal" | "vertical" | null;
    offset: number;
  } | null>(null);
  const suppressBubbleClickRef = useRef(false);
  const jumpAttemptsRef = useRef(0);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const replyBarRef = useRef<HTMLDivElement | null>(null);
  const wasReplyingRef = useRef(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollRestoreRef = useRef<{
    scrollHeight: number;
    scrollTop: number;
  } | null>(null);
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
    setReplyingTo(null);
    setActiveMessageId(null);
    setHighlightedMessageId(null);
    setPendingJumpId(null);
    jumpAttemptsRef.current = 0;
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = null;
    }
    pendingScrollRestoreRef.current = null;
    draftPromotionRef.current = null;

    return () => {
      stopTyping(conversationId);
    };
  }, [conversation.id, conversationId, title]);

  useEffect(() => {
    if (!activeMessageId) return;
    const handleDocumentClick = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-message-bubble="true"]')) {
        return;
      }
      setActiveMessageId(null);
    };
    document.addEventListener("click", handleDocumentClick);
    return () => {
      document.removeEventListener("click", handleDocumentClick);
    };
  }, [activeMessageId]);

  useEffect(() => {
    if (!jumpToMessage?.id) return;
    jumpAttemptsRef.current = 0;
    setPendingJumpId(jumpToMessage.id);
  }, [jumpToMessage]);

  useEffect(() => {
    if (!pendingJumpId) return;

    const exists = messages.some((m) => m.id === pendingJumpId);
    if (exists) {
      const container = scrollContainerRef.current;
      const targetEl = container?.querySelector(
        `[data-message-id="${CSS.escape(pendingJumpId)}"]`
      );
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      setHighlightedMessageId(pendingJumpId);
      setPendingJumpId(null);
      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = setTimeout(() => {
        setHighlightedMessageId(null);
      }, 2500);
      return;
    }

    if (hasMore && !isLoadingMore && jumpAttemptsRef.current < 15) {
      jumpAttemptsRef.current += 1;
      void loadOlderMessages();
    } else if (!hasMore && !isLoadingMore) {
      setPendingJumpId(null);
    }
  }, [pendingJumpId, messages, hasMore, isLoadingMore, loadOlderMessages]);

  const triggerLoadOlder = useCallback(() => {
    if (!hasMore || isLoadingMore) return;
    const el = scrollContainerRef.current;
    if (el) {
      pendingScrollRestoreRef.current = {
        scrollHeight: el.scrollHeight,
        scrollTop: el.scrollTop,
      };
    }
    void loadOlderMessages().then((prepended) => {
      if (!prepended) {
        pendingScrollRestoreRef.current = null;
      }
    });
  }, [hasMore, isLoadingMore, loadOlderMessages]);

  const handleMessagesScroll = () => {
    const el = scrollContainerRef.current;
    if (!el || !hasMore || isLoadingMore) return;
    if (el.scrollTop < 80) {
      triggerLoadOlder();
    }
  };

  useLayoutEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    if (lastUpdateReason === "prepend" && pendingScrollRestoreRef.current) {
      const { scrollHeight, scrollTop } = pendingScrollRestoreRef.current;
      el.scrollTop = el.scrollHeight - scrollHeight + scrollTop;
      pendingScrollRestoreRef.current = null;
      return;
    }

    if (lastUpdateReason === "initial") {
      el.scrollTop = el.scrollHeight;
      return;
    }

    if (lastUpdateReason === "append") {
      const lastMsg = messages[messages.length - 1];
      const isOwnLast =
        lastMsg &&
        owner_id != null &&
        Number(lastMsg.senderId) === Number(owner_id);
      const distanceFromBottom =
        el.scrollHeight - el.scrollTop - el.clientHeight;
      if (isOwnLast || distanceFromBottom < 140) {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      }
    }
  }, [messages, lastUpdateReason, owner_id]);

  useEffect(() => {
    if (typingUsers.length === 0) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 140) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [typingUsers]);

  useLayoutEffect(() => {
    const isReplying = Boolean(replyingTo);
    if (isReplying && !wasReplyingRef.current) {
      const scrollEl = scrollContainerRef.current;
      const barHeight = replyBarRef.current?.offsetHeight ?? 0;
      if (scrollEl && barHeight > 0) {
        scrollEl.scrollTop += barHeight;
      }
    }
    wasReplyingRef.current = isReplying;
  }, [replyingTo]);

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

  const dispatchMessage = async (
    tempId: string,
    text: string,
    replyTo?: string | null
  ) => {
    if (!owner_id) return;
    try {
      const targetConversation = await ensureRealConversation();
      const saved = await sendMessage({
        conversationId: targetConversation.id,
        senderId: owner_id,
        text,
        replyTo: replyTo ?? null,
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

    const replyToId = replyingTo?.id ?? null;
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const tempMessage: Message = {
      id: tempId,
      senderId: owner_id,
      text: trimmed,
      createdAt: new Date().toISOString(),
      replyTo: replyToId,
      status: "sending",
      seenByUserIds: [],
    };

    addOptimisticMessage(tempMessage);
    setMessage("");
    setReplyingTo(null);
    void dispatchMessage(tempId, trimmed, replyToId);
  };

  const handleRetry = (failedMsg: Message) => {
    markOptimisticStatus(failedMsg.id, "sending");
    void dispatchMessage(failedMsg.id, failedMsg.text, failedMsg.replyTo ?? null);
  };

  const messageById = useMemo(() => {
    const map = new Map<string, Message>();
    for (const item of messages) {
      map.set(item.id, item);
    }
    return map;
  }, [messages]);

  const getMemberName = useCallback(
    (userId: number) => {
      const member = members.find((m) => Number(m.userId) === Number(userId));
      return member?.displayName || member?.username || "";
    },
    [members]
  );

  const handleStartReply = (targetMessage: Message) => {
    setReplyingTo(targetMessage);
    setActiveMessageId(null);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const handleSwipePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    targetMessage: Message,
    isOwner: boolean,
    canReply: boolean
  ) => {
    if (!canReply) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const target = e.target;
    if (target instanceof Element && target.closest("button")) return;

    swipeDragRef.current = {
      id: targetMessage.id,
      message: targetMessage,
      isOwner,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      locked: null,
      offset: 0,
    };
  };

  const handleSwipePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = swipeDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;

    if (!drag.locked) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        drag.locked = "vertical";
        return;
      }
      // Only lock horizontal swipe in the reply direction:
      // own messages swipe left (dx < 0), received messages swipe right (dx > 0)
      if ((drag.isOwner && dx >= 0) || (!drag.isOwner && dx <= 0)) {
        drag.locked = "vertical";
        return;
      }
      drag.locked = "horizontal";
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if pointer capture is unavailable
      }
    }

    if (drag.locked !== "horizontal") return;

    const directed = drag.isOwner ? Math.min(0, dx) : Math.max(0, dx);
    const abs = Math.abs(directed);
    const damped =
      abs <= SWIPE_REPLY_THRESHOLD
        ? abs
        : SWIPE_REPLY_THRESHOLD + (abs - SWIPE_REPLY_THRESHOLD) * 0.35;
    const clamped = Math.min(SWIPE_REPLY_MAX, damped);
    const nextOffset = drag.isOwner ? -clamped : clamped;

    drag.offset = nextOffset;
    setSwipeState({ id: drag.id, offset: nextOffset });
  };

  const finishSwipe = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const drag = swipeDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const didHorizontalSwipe =
      drag.locked === "horizontal" && Math.abs(drag.offset) > 6;
    const shouldReply =
      !cancelled &&
      drag.locked === "horizontal" &&
      Math.abs(drag.offset) >= SWIPE_REPLY_THRESHOLD;
    const targetMsg = drag.message;

    swipeDragRef.current = null;
    setSwipeState(null);

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    if (didHorizontalSwipe) {
      suppressBubbleClickRef.current = true;
      setTimeout(() => {
        suppressBubbleClickRef.current = false;
      }, 120);
    }

    if (shouldReply) {
      handleStartReply(targetMsg);
    }
  };

  const latestMessage = messages[messages.length - 1];
  const lastOwnSentMessageId =
    latestMessage &&
    owner_id != null &&
    Number(latestMessage.senderId) === Number(owner_id) &&
    (latestMessage.status ?? "sent") === "sent"
      ? latestMessage.id
      : undefined;

  const isGroupChat = members.length > 2;

  const otherMemberIds = useMemo(
    () =>
      members
        .filter((m) => owner_id == null || Number(m.userId) !== Number(owner_id))
        .map((m) => Number(m.userId)),
    [members, owner_id]
  );
  const presenceByUserId = usePresence(otherMemberIds);

  const onlineOtherCount = otherMemberIds.filter(
    (id) => presenceByUserId[id]?.online
  ).length;
  const privatePeerPresence =
    !isGroupChat && otherMemberIds.length === 1
      ? presenceByUserId[otherMemberIds[0]]
      : undefined;
  const isHeaderOnline = isGroupChat
    ? onlineOtherCount > 0
    : Boolean(privatePeerPresence?.online);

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
            <div className="flex-1 min-w-0 flex items-center gap-3">
              <div className="relative flex-none">
                <UserAvatar
                  src={conversation.avatar}
                  name={title}
                  sizeClassName="w-10 h-10"
                />
                {!isDraft && isHeaderOnline && (
                  <span
                    title={t("status.online")}
                    aria-label={t("status.online")}
                    className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-surface"
                  />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-text font-semibold text-[15px] leading-tight truncate">
                  {title ?? t("chat.title")}
                </div>
                {!isDraft && (
                  <div className="text-xs text-muted-text leading-tight mt-0.5 truncate">
                    {isGroupChat
                      ? onlineOtherCount > 0
                        ? `${onlineOtherCount} ${t("status.online").toLowerCase()}`
                        : null
                      : privatePeerPresence?.online
                      ? t("status.online")
                      : privatePeerPresence?.lastSeen
                      ? t("status.lastSeen", {
                          time: formatLastSeen(privatePeerPresence.lastSeen),
                        })
                      : otherMemberIds.length === 1
                      ? t("status.offline")
                      : null}
                  </div>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1 flex-none">
              <button
                type="button"
                onClick={() => {
                  setNameInput(title ?? "");
                  setRenameError(null);
                  setIsRenaming(true);
                }}
                title="Đổi tên hội thoại"
                aria-label="Đổi tên hội thoại"
                className="p-1.5 rounded-md text-muted-text hover:text-text hover:bg-background transition-colors"
              >
                <Pencil className="w-4 h-4" />
              </button>
              {onToggleInfo && (
                <button
                  type="button"
                  onClick={onToggleInfo}
                  title={t("chat.info")}
                  aria-label={t("chat.info")}
                  aria-pressed={isInfoOpen}
                  className={`md:hidden p-1.5 rounded-md transition-colors ${
                    isInfoOpen
                      ? "bg-background text-primary"
                      : "text-muted-text hover:text-text hover:bg-background"
                  }`}
                >
                  <PanelRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <div
        ref={scrollContainerRef}
        onScroll={handleMessagesScroll}
        className="flex-1 p-3 overflow-y-auto overflow-x-hidden"
      >
        {isLoadingInitial && messages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-muted-text text-sm">
            {t("common.loading")}
          </div>
        ) : initialError && messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center gap-3 text-center px-4">
            <AlertCircle className="w-8 h-8 text-red-500" />
            <p className="text-sm text-muted-text">
              {t("chat.loadMessagesError")}
            </p>
            <button
              type="button"
              onClick={reloadInitial}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary text-primary-text text-sm font-medium hover:opacity-90 transition-opacity"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{t("chat.retry")}</span>
            </button>
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-muted-text">
            {t("chat.empty")}
          </div>
        ) : (
          <>
            {(hasMore || isLoadingMore || loadMoreError) && (
              <div className="flex flex-col items-center gap-1.5 mb-3">
                {isLoadingMore ? (
                  <span className="text-xs text-muted-text py-1">
                    {t("chat.loadingMore")}
                  </span>
                ) : loadMoreError ? (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-red-500">{t("chat.loadMoreError")}</span>
                    <button
                      type="button"
                      onClick={triggerLoadOlder}
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{t("chat.retry")}</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={triggerLoadOlder}
                    className="text-xs px-3 py-1 rounded-full border border-border text-muted-text hover:text-text hover:bg-background transition-colors"
                  >
                    {t("chat.loadMore")}
                  </button>
                )}
              </div>
            )}
            {messages.map((m, index) => {
            const prevMsg = index > 0 ? messages[index - 1] : undefined;
            const nextMsg =
              index < messages.length - 1 ? messages[index + 1] : undefined;
            const showDivider = shouldShowTimestampDivider(prevMsg, m);
            const dividerLabel = showDivider
              ? formatDividerTimestamp(m.createdAt, prevMsg?.createdAt)
              : "";
            const nextShowsDivider = nextMsg
              ? shouldShowTimestampDivider(m, nextMsg)
              : false;
            const sameAsPrev =
              !showDivider && !m.replyTo && isSameMessageGroup(prevMsg, m);
            const sameAsNext =
              !nextShowsDivider &&
              !nextMsg?.replyTo &&
              isSameMessageGroup(m, nextMsg);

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
            const isActive = activeMessageId === m.id;
            const bubbleRadiusClass = getBubbleRadiusClass(
              isOwner,
              sameAsPrev,
              sameAsNext
            );

            const repliedMsg = m.replyTo ? messageById.get(m.replyTo) : undefined;
            const repliedTargetIsOwner =
              repliedMsg &&
              owner_id != null &&
              Number(repliedMsg.senderId) === Number(owner_id);
            const repliedHeader = m.replyTo
              ? repliedMsg
                ? isOwner
                  ? repliedTargetIsOwner
                    ? t("chat.repliedToSelf")
                    : t("chat.youRepliedToUser", {
                        target: getMemberName(repliedMsg.senderId),
                      })
                  : repliedTargetIsOwner
                  ? t("chat.repliedToYou", { name: senderName || "" })
                  : Number(repliedMsg.senderId) === Number(m.senderId)
                  ? t("chat.repliedToSelf")
                  : t("chat.repliedToUser", {
                      sender: senderName || "",
                      target: getMemberName(repliedMsg.senderId),
                    })
                : t("chat.reply")
              : null;

            const canReply = status === "sent" && !m.id.startsWith("temp-");
            const swipeOffset = swipeState?.id === m.id ? swipeState.offset : 0;
            const isSwipingThis = swipeOffset !== 0;
            const swipeProgress = Math.min(
              1,
              Math.abs(swipeOffset) / SWIPE_REPLY_THRESHOLD
            );
            const swipeReady = Math.abs(swipeOffset) >= SWIPE_REPLY_THRESHOLD;

            return (
              <Fragment key={m.id}>
                {showDivider && dividerLabel && (
                  <div className="text-[11px] font-medium text-muted-text text-center my-4 select-none">
                    {dividerLabel}
                  </div>
                )}
                <div
                  data-message-id={m.id}
                  onPointerDown={(e) =>
                    handleSwipePointerDown(e, m, isOwner, canReply)
                  }
                  onPointerMove={handleSwipePointerMove}
                  onPointerUp={(e) => finishSwipe(e, false)}
                  onPointerCancel={(e) => finishSwipe(e, true)}
                  className={`group/msg relative flex touch-pan-y ${
                    isSwipingThis ? "select-none" : ""
                  } ${
                    highlightedMessageId === m.id ? "relative z-20" : ""
                  } ${m.replyTo ? "mt-2" : ""} ${
                    sameAsNext ? "mb-0.5" : "mb-3"
                  } ${isOwner ? "justify-end" : "justify-start"}`}
                >
                  {isSwipingThis && (
                    <div
                      aria-hidden="true"
                      style={{
                        opacity: swipeProgress,
                        transform: `translateY(-50%) scale(${
                          0.6 + swipeProgress * 0.45
                        })`,
                      }}
                      className={`pointer-events-none absolute top-1/2 ${
                        isOwner ? "right-2" : "left-2"
                      } w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                        swipeReady
                          ? "bg-primary text-primary-text"
                          : "bg-background-click text-muted-text"
                      }`}
                    >
                      <Reply className="w-4 h-4" />
                    </div>
                  )}
                  <div
                    style={
                      isSwipingThis
                        ? { transform: `translateX(${swipeOffset}px)` }
                        : undefined
                    }
                    className={`max-w-[85%] sm:max-w-[72%] min-w-0 flex flex-col ${
                      isSwipingThis
                        ? ""
                        : "transition-transform duration-150 ease-out"
                    } ${isOwner ? "items-end" : "items-start"}`}
                  >
                    {!isOwner && senderName && (
                      <span
                        className={`text-xs text-muted-text ml-10 overflow-hidden transition-all duration-150 ${
                          isActive ? "max-h-5 mb-1 opacity-100" : "max-h-0 opacity-0"
                        }`}
                      >
                        {senderName}
                      </span>
                    )}

                    {m.replyTo && (
                      <div
                        className={`flex flex-col max-w-full ${
                          isOwner ? "items-end" : "items-start ml-10"
                        }`}
                      >
                        <span className="inline-flex items-center gap-1 text-xs text-muted-text mb-1 px-1">
                          <Reply className="w-3.5 h-3.5 flex-none" />
                          <span className="truncate">{repliedHeader}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (m.replyTo) {
                              jumpAttemptsRef.current = 0;
                              setPendingJumpId(m.replyTo);
                            }
                          }}
                          className="max-w-full px-3.5 pt-2 pb-4 -mb-3 rounded-[18px] bg-reply-quote text-sm text-muted-text hover:bg-background-click transition-colors truncate text-left"
                        >
                          {repliedMsg?.text || t("chat.repliedMessageUnavailable")}
                        </button>
                      </div>
                    )}

                    <div className="relative z-10 flex items-center gap-1.5 max-w-full min-w-0">
                      {!isOwner &&
                        (!sameAsNext ? (
                          <div className="self-end flex-none">
                            <UserAvatar
                              src={sender?.avatar}
                              name={senderName}
                              sizeClassName="w-8 h-8"
                              textClassName="text-xs"
                            />
                          </div>
                        ) : (
                          <div className="w-8 flex-none" />
                        ))}

                      {isOwner && canReply && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleStartReply(m);
                          }}
                          title={t("chat.reply")}
                          aria-label={t("chat.reply")}
                          className={`p-1.5 rounded-full text-muted-text hover:text-text hover:bg-background transition-all flex-none ${
                            isActive
                              ? "opacity-100"
                              : "opacity-0 group-hover/msg:opacity-100 focus:opacity-100"
                          }`}
                        >
                          <Reply className="w-4 h-4" />
                        </button>
                      )}

                      <div
                        data-message-bubble="true"
                        onClick={() => {
                          if (suppressBubbleClickRef.current) return;
                          setActiveMessageId((prev) =>
                            prev === m.id ? null : m.id
                          );
                        }}
                        className={`px-3.5 py-2 min-w-0 max-w-full whitespace-pre-wrap break-words [overflow-wrap:anywhere] cursor-pointer transition-all ${bubbleRadiusClass} ${
                          highlightedMessageId === m.id
                            ? "ring-[1.5px] ring-accent"
                            : ""
                        } ${
                          isOwner
                            ? status === "failed"
                              ? "bg-primary text-primary-text opacity-45"
                              : "bg-primary text-primary-text"
                            : "bg-background-click text-text"
                        }`}
                      >
                        {m.text}
                      </div>

                      {!isOwner && canReply && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleStartReply(m);
                          }}
                          title={t("chat.reply")}
                          aria-label={t("chat.reply")}
                          className={`p-1.5 rounded-full text-muted-text hover:text-text hover:bg-background transition-all flex-none ${
                            isActive
                              ? "opacity-100"
                              : "opacity-0 group-hover/msg:opacity-100 focus:opacity-100"
                          }`}
                        >
                          <Reply className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {status === "sent" && timeLabel && (
                      <span
                        className={`text-xs text-muted-text overflow-hidden transition-all duration-150 ${
                          isActive ? "max-h-5 mt-1 opacity-100" : "max-h-0 opacity-0"
                        } ${isOwner ? "text-right" : "text-left ml-10"}`}
                      >
                        {timeLabel}
                      </span>
                    )}

                    {(status === "failed" ||
                      (status === "sent" && isLastOwnSent)) && (
                      <div
                        className={`flex items-center gap-2 mt-1 text-xs ${
                          isOwner ? "justify-end" : "justify-start ml-10"
                        }`}
                      >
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
              </Fragment>
            );
          })}
          </>
        )}
        {typingUsers.length > 0 && (
          <div className="flex justify-start mb-0.5">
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

      <div className="border-t border-border flex flex-col">
        {replyingTo && (
          <div
            ref={replyBarRef}
            className="px-3 pt-2.5 pb-1.5 flex items-start justify-between gap-2 bg-surface"
          >
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-text truncate">
                {owner_id != null &&
                Number(replyingTo.senderId) === Number(owner_id)
                  ? t("chat.replyingToSelf")
                  : t("chat.replyingToUser", {
                      name: getMemberName(replyingTo.senderId),
                    })}
              </div>
              <div className="text-xs text-muted-text truncate mt-0.5">
                {replyingTo.text}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setReplyingTo(null)}
              title={t("common.cancel")}
              aria-label={t("common.cancel")}
              className="p-1 rounded-md text-muted-text hover:text-text hover:bg-background transition-colors flex-none"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <div className="p-3 flex gap-2">
          <input
            ref={inputRef}
            value={message}
            placeholder={t("chat.placeholder")}
            onChange={(e) => handleInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleSend();
              } else if (e.key === "Escape" && replyingTo) {
                setReplyingTo(null);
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