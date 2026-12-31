import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getLocale, t } from "../../../i18n";
import { useChatMessages } from "../hooks/useChatMessages";
import { usePresence } from "../hooks/usePresence";
import { sendMessage, sendTypingStatus, toggleMessageReaction, uploadChatImage } from "../services/chat.service";
import { useChatStore } from "../chat.store";
import {
  createConversation,
  renameConversation,
} from "../services/conversation.service";
import { AlertCircle, ArrowLeft, Check, ChevronLeft, ChevronRight, ExternalLink, ImagePlus, PanelRight, Pencil, Plus, Reply, RotateCcw, Send, Smile, SmilePlus, X } from "lucide-react";
import type { Conversation } from "../types/Conversation";
import type { ConversationType } from "../types/ConversationResponse";
import type { Message, MessageType } from "../types/Message";
import UserAvatar from "../../../components/UserAvatar";
import EmojiPicker from "./EmojiPicker";
import GifPicker from "./GifPicker";
import { playSendMessageSound } from "../utils/chatSound";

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
const LONG_PRESS_DURATION_MS = 450;
const LONG_PRESS_MOVE_TOLERANCE = 10;
const MAX_MESSAGE_LENGTH = 2000;
const MAX_CHAT_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_CHAT_IMAGES_PER_MESSAGE = 6;
const ALLOWED_CHAT_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);
const LIKE_EMOJI = "👍";
const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;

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

const formatSeenAtLabel = (iso?: string | null): string => {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const timePart = `${hh}:${mm}`;

  if (isSameCalendarDay(date, now)) {
    return timePart;
  }

  const locale = getLocale();
  const diffDays = Math.floor(
    (new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() -
      new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()) /
      (24 * 60 * 60 * 1000)
  );

  if (diffDays > 0 && diffDays < 7) {
    const viDays = [
      "Chủ Nhật",
      "Thứ Hai",
      "Thứ Ba",
      "Thứ Tư",
      "Thứ Năm",
      "Thứ Sáu",
      "Thứ Bảy",
    ];
    const enDays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const dayLabel =
      locale === "vi" ? viDays[date.getDay()] : enDays[date.getDay()];
    return `${dayLabel} ${timePart}`;
  }

  const dd = String(date.getDate()).padStart(2, "0");
  const mo = String(date.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mo} ${timePart}`;
};

const formatMessagePreview = (msg?: Message | null): string => {
  if (!msg) return "";
  const trimmedText = msg.text?.trim() ?? "";
  const mediaCount = msg.images?.length ?? 0;
  const resolvedType: MessageType =
    msg.type ??
    (mediaCount > 0 && trimmedText
      ? "TEXT_IMAGE"
      : mediaCount > 0
      ? "IMAGE"
      : "TEXT");

  if (resolvedType === "GIF") {
    return trimmedText
      ? `${t("chat.gifLabel")} ${trimmedText}`
      : t("chat.gifLabel");
  }
  if (resolvedType === "TEXT_IMAGE") {
    const prefix =
      mediaCount > 1
        ? t("chat.imagesCountLabel", { count: String(mediaCount) })
        : t("chat.imageLabel");
    return trimmedText ? `${prefix} ${trimmedText}` : prefix;
  }
  if (resolvedType === "IMAGE") {
    return mediaCount > 1
      ? t("chat.imagesCountLabel", { count: String(mediaCount) })
      : t("chat.imageLabel");
  }
  return trimmedText;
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
    lastUpdateSeq,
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
  const [reactionBarState, setReactionBarState] = useState<{
    messageId: string;
    top: number;
    left: number;
  } | null>(null);
  const reactionBarMessageId = reactionBarState?.messageId ?? null;
  const [reactionPickerMessageId, setReactionPickerMessageId] = useState<string | null>(null);
  const [showInputEmojiPicker, setShowInputEmojiPicker] = useState(false);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [pendingImages, setPendingImages] = useState<
    Array<{ id: string; file: File; previewUrl: string }>
  >([]);
  const [imageError, setImageError] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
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
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef(false);
  const jumpAttemptsRef = useRef(0);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const pendingFilesByTempIdRef = useRef<Map<string, File[]>>(new Map());
  const replyBarRef = useRef<HTMLDivElement | null>(null);
  const wasReplyingRef = useRef(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const handledScrollSeqRef = useRef(0);
  const stickToBottomRef = useRef(true);
  const forceStickUntilRef = useRef(0);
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
    setReactionBarState(null);
    setReactionPickerMessageId(null);
    setShowInputEmojiPicker(false);
    setShowGifPicker(false);
    setPendingImages((prev) => {
      prev.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      return [];
    });
    setImageError(null);
    setLightboxIndex(null);
    setHighlightedMessageId(null);
    setPendingJumpId(null);
    jumpAttemptsRef.current = 0;
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = null;
    }
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressTriggeredRef.current = false;
    pendingScrollRestoreRef.current = null;
    stickToBottomRef.current = true;
    forceStickUntilRef.current = Date.now() + 1500;
    draftPromotionRef.current = null;

    return () => {
      stopTyping(conversationId);
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    };
  }, [conversation.id, conversationId, title]);

  useEffect(() => {
    if (!activeMessageId && !reactionBarMessageId && !showInputEmojiPicker && !showGifPicker) return;
    const handleDocumentClick = (event: MouseEvent) => {
      const target = event.target;
      if (
        target instanceof Element &&
        (target.closest('[data-message-bubble="true"]') ||
          target.closest('[data-reaction-ui="true"]') ||
          target.closest('[data-emoji-input="true"]') ||
          target.closest('[data-gif-input="true"]'))
      ) {
        return;
      }
      setActiveMessageId(null);
      setReactionBarState(null);
      setShowInputEmojiPicker(false);
      setShowGifPicker(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setReactionBarState(null);
        setReactionPickerMessageId(null);
        setShowInputEmojiPicker(false);
        setShowGifPicker(false);
        setLightboxIndex(null);
      }
    };
    document.addEventListener("click", handleDocumentClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("click", handleDocumentClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [activeMessageId, reactionBarMessageId, showInputEmojiPicker, showGifPicker]);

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
    if (reactionBarState) {
      setReactionBarState(null);
    }
    const el = scrollContainerRef.current;
    if (!el) return;
    if (Date.now() >= forceStickUntilRef.current) {
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      stickToBottomRef.current = distanceFromBottom < 100;
    }
    if (!hasMore || isLoadingMore) return;
    if (el.scrollTop < 80) {
      triggerLoadOlder();
    }
  };

  const handleChatImageLoad = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el || (!stickToBottomRef.current && Date.now() >= forceStickUntilRef.current)) {
      return;
    }
    el.scrollTop = el.scrollHeight;
    requestAnimationFrame(() => {
      if (scrollContainerRef.current && stickToBottomRef.current) {
        scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
      }
    });
  }, []);

  useLayoutEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (lastUpdateSeq === 0 || lastUpdateSeq === handledScrollSeqRef.current) {
      return;
    }
    handledScrollSeqRef.current = lastUpdateSeq;

    if (lastUpdateReason === "prepend" && pendingScrollRestoreRef.current) {
      const { scrollHeight, scrollTop } = pendingScrollRestoreRef.current;
      el.scrollTop = el.scrollHeight - scrollHeight + scrollTop;
      pendingScrollRestoreRef.current = null;
      return;
    }

    if (lastUpdateReason === "initial") {
      stickToBottomRef.current = true;
      forceStickUntilRef.current = Date.now() + 1500;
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
        stickToBottomRef.current = true;
        forceStickUntilRef.current = Date.now() + 1500;
        el.scrollTop = el.scrollHeight;
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      }
    }
  }, [messages, lastUpdateReason, lastUpdateSeq, owner_id]);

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

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const MAX_INPUT_HEIGHT = 144;
    el.style.height = "auto";
    const nextHeight = Math.min(el.scrollHeight, MAX_INPUT_HEIGHT);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > MAX_INPUT_HEIGHT ? "auto" : "hidden";
  }, [message]);

  const handleInputChange = (value: string) => {
    const clamped =
      value.length > MAX_MESSAGE_LENGTH
        ? value.slice(0, MAX_MESSAGE_LENGTH)
        : value;
    setMessage(clamped);
    if (!conversationId) return;

    const trimmed = clamped.trim();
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
    replyTo?: string | null,
    imageFiles?: File[] | null,
    directImageUrls?: string[] | null,
    directGifUrls?: string[] | null
  ) => {
    if (!owner_id) return;
    try {
      const targetConversation = await ensureRealConversation();
      const imageUrls: string[] =
        directImageUrls && directImageUrls.length > 0 ? [...directImageUrls] : [];
      const gifUrls: string[] =
        directGifUrls && directGifUrls.length > 0 ? [...directGifUrls] : [];

      if (imageFiles && imageFiles.length > 0) {
        const uploads = await Promise.all(
          imageFiles.map((file) => uploadChatImage(file))
        );
        uploads.forEach((upload, idx) => {
          const contentType = (
            upload.contentType ||
            imageFiles[idx]?.type ||
            ""
          ).toLowerCase();
          if (contentType === "image/gif") {
            gifUrls.push(upload.url);
          } else {
            imageUrls.push(upload.url);
          }
        });
      }
      const saved = await sendMessage({
        conversationId: targetConversation.id,
        senderId: owner_id,
        text,
        imageUrls: imageUrls.length > 0 ? imageUrls : undefined,
        gifUrls: gifUrls.length > 0 ? gifUrls : undefined,
        replyTo: replyTo ?? null,
      });
      pendingFilesByTempIdRef.current.delete(tempId);
      resolveOptimisticMessage(tempId, saved);
      if (isDraft) {
        onDraftPromoted?.({
          ...targetConversation,
          lastMessageId: saved.id,
          lastMessageText: formatMessagePreview(saved) || null,
          lastMessageAt: saved.createdAt,
        });
      }
    } catch (err: any) {
      if (imageFiles && imageFiles.length > 0) {
        const msg = err?.response?.data?.message;
        if (typeof msg === "string" && msg.trim()) {
          setImageError(msg);
        }
      }
      markOptimisticStatus(tempId, "failed");
    }
  };

  const quickEmoji = conversation.quickEmoji?.trim() || LIKE_EMOJI;

  const removePendingImage = (id: string) => {
    setPendingImages((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleSelectImageFiles = (files: FileList | File[] | null | undefined) => {
    if (!files || files.length === 0) return;
    const fileArray = Array.from(files);
    const validFiles: File[] = [];
    let hadInvalid = false;

    for (const file of fileArray) {
      const type = (file.type || "").toLowerCase();
      if (!ALLOWED_CHAT_IMAGE_TYPES.has(type) || file.size > MAX_CHAT_IMAGE_BYTES) {
        hadInvalid = true;
        continue;
      }
      validFiles.push(file);
    }

    let exceededLimit = false;
    setPendingImages((prev) => {
      const remainingSlots = MAX_CHAT_IMAGES_PER_MESSAGE - prev.length;
      if (remainingSlots <= 0) {
        exceededLimit = validFiles.length > 0;
        return prev;
      }
      if (validFiles.length > remainingSlots) {
        exceededLimit = true;
      }
      const accepted = validFiles.slice(0, remainingSlots).map((file) => ({
        id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      }));
      return [...prev, ...accepted];
    });

    if (hadInvalid) {
      setImageError(t("chat.imageInvalid"));
    } else if (exceededLimit) {
      setImageError(
        t("chat.imageMaxCount", { max: String(MAX_CHAT_IMAGES_PER_MESSAGE) })
      );
    } else {
      setImageError(null);
    }

    if (validFiles.length > 0) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  };

  const sendTextContent = (
    textToSend: string,
    imageAttachments?: Array<{ id: string; file: File; previewUrl: string }>
  ) => {
    const trimmed = textToSend.trim();
    const attachments = imageAttachments ?? [];
    if ((!trimmed && attachments.length === 0) || !owner_id) {
      return;
    }

    stopTyping(conversationId);

    const replyToId = replyingTo?.id ?? null;
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    if (attachments.length > 0) {
      pendingFilesByTempIdRef.current.set(
        tempId,
        attachments.map((a) => a.file)
      );
    }
    const allAttachmentsAreGif =
      attachments.length > 0 &&
      attachments.every((a) => (a.file.type || "").toLowerCase() === "image/gif");
    const optimisticType: MessageType =
      attachments.length === 0
        ? "TEXT"
        : trimmed
        ? "TEXT_IMAGE"
        : allAttachmentsAreGif
        ? "GIF"
        : "IMAGE";
    const tempMessage: Message = {
      id: tempId,
      senderId: owner_id,
      type: optimisticType,
      text: trimmed,
      images: attachments.map((a) => a.previewUrl),
      createdAt: new Date().toISOString(),
      replyTo: replyToId,
      status: "sending",
      seenByUserIds: [],
    };

    addOptimisticMessage(tempMessage);
    playSendMessageSound();
    setReplyingTo(null);
    void dispatchMessage(
      tempId,
      trimmed,
      replyToId,
      attachments.length > 0 ? attachments.map((a) => a.file) : null
    );
  };

  const handleSend = () => {
    const trimmed = message.trim();
    if ((!trimmed && pendingImages.length === 0) || !owner_id) {
      return;
    }
    const imagesToSend = pendingImages;
    setMessage("");
    setPendingImages([]);
    setImageError(null);
    sendTextContent(trimmed, imagesToSend);
  };

  const handleSendQuickEmoji = () => {
    setShowInputEmojiPicker(false);
    setShowGifPicker(false);
    sendTextContent(quickEmoji);
  };

  const handleSendGif = (gifUrl: string) => {
    if (!gifUrl || !owner_id) return;
    setShowGifPicker(false);
    setShowInputEmojiPicker(false);
    stopTyping(conversationId);

    const replyToId = replyingTo?.id ?? null;
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const tempMessage: Message = {
      id: tempId,
      senderId: owner_id,
      type: "GIF",
      text: "",
      images: [gifUrl],
      createdAt: new Date().toISOString(),
      replyTo: replyToId,
      status: "sending",
      seenByUserIds: [],
    };

    addOptimisticMessage(tempMessage);
    playSendMessageSound();
    setReplyingTo(null);
    void dispatchMessage(tempId, "", replyToId, null, null, [gifUrl]);
  };

  const handleRetry = (failedMsg: Message) => {
    markOptimisticStatus(failedMsg.id, "sending");
    const retryFiles = pendingFilesByTempIdRef.current.get(failedMsg.id) ?? null;
    const directUrls =
      !retryFiles && failedMsg.images && failedMsg.images.length > 0
        ? failedMsg.images.filter((url) => !url.startsWith("blob:"))
        : null;
    const isGifMessage = failedMsg.type === "GIF";
    void dispatchMessage(
      failedMsg.id,
      failedMsg.text,
      failedMsg.replyTo ?? null,
      retryFiles,
      isGifMessage ? null : directUrls,
      isGifMessage ? directUrls : null
    );
  };

  const messageById = useMemo(() => {
    const map = new Map<string, Message>();
    for (const item of messages) {
      map.set(item.id, item);
    }
    return map;
  }, [messages]);

  const conversationImages = useMemo(() => {
    const items: Array<{
      url: string;
      messageId: string;
      imgIdx: number;
      caption: string;
    }> = [];
    for (const item of messages) {
      if (!item.images || item.images.length === 0) continue;
      item.images.forEach((url, imgIdx) => {
        items.push({
          url,
          messageId: item.id,
          imgIdx,
          caption: item.text,
        });
      });
    }
    return items;
  }, [messages]);

  const openLightboxFor = useCallback(
    (messageId: string, imgIdx: number, url: string) => {
      const idx = conversationImages.findIndex(
        (item) => item.messageId === messageId && item.imgIdx === imgIdx
      );
      if (idx !== -1) {
        setLightboxIndex(idx);
        return;
      }
      const byUrl = conversationImages.findIndex((item) => item.url === url);
      if (byUrl !== -1) {
        setLightboxIndex(byUrl);
      }
    },
    [conversationImages]
  );

  useEffect(() => {
    if (lightboxIndex == null) return;
    const handleLightboxKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setLightboxIndex(null);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        setLightboxIndex((prev) => (prev != null && prev > 0 ? prev - 1 : prev));
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        setLightboxIndex((prev) =>
          prev != null && prev < conversationImages.length - 1 ? prev + 1 : prev
        );
      }
    };
    document.addEventListener("keydown", handleLightboxKey);
    return () => {
      document.removeEventListener("keydown", handleLightboxKey);
    };
  }, [lightboxIndex, conversationImages.length]);

  const getMemberName = useCallback(
    (userId: number) => {
      const member = members.find((m) => Number(m.userId) === Number(userId));
      return member?.nickname || member?.displayName || member?.username || "";
    },
    [members]
  );

  const openReactionBar = useCallback(
    (
      messageId: string,
      isOwner: boolean,
      anchorRect?: DOMRect | null,
      pointer?: { x: number; y: number }
    ) => {
      const BAR_WIDTH = 248;
      const BAR_HEIGHT = 44;
      const containerRect = scrollContainerRef.current?.getBoundingClientRect();
      const minTop = (containerRect?.top ?? 64) + 8;
      const maxTop = Math.max(
        minTop,
        (containerRect?.bottom ?? window.innerHeight - 80) - BAR_HEIGHT - 8
      );
      const minLeft = (containerRect?.left ?? 8) + 8;
      const maxLeft = Math.max(
        minLeft,
        (containerRect?.right ?? window.innerWidth - 8) - BAR_WIDTH - 8
      );

      let idealTop =
        pointer != null
          ? pointer.y - BAR_HEIGHT - 12
          : anchorRect
          ? anchorRect.top - BAR_HEIGHT - 8
          : minTop;
      if (idealTop < minTop) {
        idealTop =
          pointer != null
            ? Math.min(maxTop, pointer.y + 16)
            : minTop;
      }
      const clampedTop = Math.min(maxTop, Math.max(minTop, idealTop));

      const idealLeft =
        pointer != null
          ? pointer.x - BAR_WIDTH / 2
          : anchorRect
          ? isOwner
            ? anchorRect.right - BAR_WIDTH
            : anchorRect.left
          : minLeft;
      const clampedLeft = Math.min(maxLeft, Math.max(minLeft, idealLeft));

      setShowInputEmojiPicker(false);
      setReactionBarState({
        messageId,
        top: clampedTop,
        left: clampedLeft,
      });
    },
    []
  );

  const handleStartReply = (targetMessage: Message) => {
    setReplyingTo(targetMessage);
    setActiveMessageId(null);
    setReactionBarState(null);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const handleToggleReaction = useCallback(
    async (targetMessage: Message, emoji: string) => {
      if (
        !conversationId ||
        owner_id == null ||
        targetMessage.id.startsWith("temp-") ||
        (targetMessage.status ?? "sent") !== "sent"
      ) {
        return;
      }

      const store = useChatStore.getState();
      const prevReactions = store.toggleOptimisticReaction(
        conversationId,
        targetMessage.id,
        owner_id,
        emoji
      );

      try {
        const res = await toggleMessageReaction(
          Number(conversationId),
          targetMessage.id,
          emoji
        );
        useChatStore
          .getState()
          .applyMessageReaction(conversationId, res.messageId, res.reactions ?? {});
      } catch (err) {
        console.error("Failed to toggle message reaction:", err);
        if (prevReactions) {
          useChatStore
            .getState()
            .applyMessageReaction(conversationId, targetMessage.id, prevReactions);
        }
      }
    },
    [conversationId, owner_id]
  );

  const handleInsertEmoji = (emoji: string) => {
    const input = inputRef.current;
    if (!input) {
      handleInputChange(message + emoji);
      return;
    }
    const start = input.selectionStart ?? message.length;
    const end = input.selectionEnd ?? message.length;
    const nextValue = message.slice(0, start) + emoji + message.slice(end);
    handleInputChange(nextValue);
    requestAnimationFrame(() => {
      input.focus();
      const nextPos = start + emoji.length;
      input.setSelectionRange(nextPos, nextPos);
    });
  };

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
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

    clearLongPressTimer();
    longPressTriggeredRef.current = false;

    if (target instanceof Element && target.closest('[data-message-bubble="true"]')) {
      const bubbleEl = target.closest('[data-message-bubble="true"]');
      const pointerX = e.clientX;
      const pointerY = e.clientY;
      longPressTimerRef.current = setTimeout(() => {
        longPressTimerRef.current = null;
        longPressTriggeredRef.current = true;
        suppressBubbleClickRef.current = true;
        swipeDragRef.current = null;
        setSwipeState(null);
        window.getSelection()?.removeAllRanges();
        setActiveMessageId(targetMessage.id);
        openReactionBar(
          targetMessage.id,
          isOwner,
          bubbleEl?.getBoundingClientRect() ?? null,
          { x: pointerX, y: pointerY }
        );
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          try {
            navigator.vibrate(15);
          } catch {
            // ignore
          }
        }
      }, LONG_PRESS_DURATION_MS);
    }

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

    if (
      Math.abs(dx) > LONG_PRESS_MOVE_TOLERANCE ||
      Math.abs(dy) > LONG_PRESS_MOVE_TOLERANCE
    ) {
      clearLongPressTimer();
    }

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
    clearLongPressTimer();
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      suppressBubbleClickRef.current = true;
      setTimeout(() => {
        suppressBubbleClickRef.current = false;
      }, 200);
      return;
    }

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
            const senderName =
              sender?.nickname || sender?.displayName || sender?.username;
            const status = m.status ?? "sent";
            const seenReaders = Array.from(
              new Set(
                (m.seenByUserIds ?? [])
                  .map((uid) => Number(uid))
                  .filter((uid) => owner_id == null || uid !== Number(owner_id))
              )
            ).map((uid) => {
              const member = members.find((mem) => Number(mem.userId) === uid);
              const readAt = m.seenAtByUserId?.[String(uid)] ?? null;
              return {
                userId: uid,
                name:
                  member?.nickname ||
                  member?.displayName ||
                  member?.username ||
                  `#${uid}`,
                avatar: member?.avatar ?? null,
                readAt,
              };
            });
            const seenCount = seenReaders.length;
            const seenReaderNames = seenReaders.map((r) => r.name).join(", ");
            const formatReaderLine = (reader: { name: string; readAt: string | null }) => {
              const timeStr = formatSeenAtLabel(reader.readAt);
              return timeStr
                ? t("chat.seenByAt", { name: reader.name, time: timeStr })
                : t("chat.seenByNames", { names: reader.name });
            };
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

            const hasImages = Boolean(m.images && m.images.length > 0);
            const hasText = Boolean(m.text && m.text.trim().length > 0);
            const isStackImages = Boolean(m.images && m.images.length > 4);
            const isStackWithText = isStackImages && hasText;
            const isCardWithText = hasImages && !isStackImages && hasText;
            const isMediaOnly = hasImages && !hasText;

            const canReply = status === "sent" && !m.id.startsWith("temp-");
            const isReactionBarOpen = reactionBarMessageId === m.id;
            const reactionEntries = Object.entries(m.reactions ?? {}).filter(
              ([, users]) => Array.isArray(users) && users.length > 0
            );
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
                    reactionEntries.length > 0
                      ? sameAsNext
                        ? "mb-2"
                        : "mb-3.5"
                      : sameAsNext
                      ? "mb-0.5"
                      : "mb-3"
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
                    {!isOwner && senderName && !sameAsPrev && (
                      <span className="text-xs text-muted-text ml-10 mb-1">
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
                          {formatMessagePreview(repliedMsg) ||
                            t("chat.repliedMessageUnavailable")}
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

                      {isOwner && (
                        <div
                          data-reaction-ui="true"
                          className={`flex items-center gap-0.5 flex-none transition-all ${
                            isActive || isReactionBarOpen
                              ? "opacity-100"
                              : "opacity-0 group-hover/msg:opacity-100 focus-within:opacity-100"
                          }`}
                        >
                          {status === "sent" && timeLabel && (
                            <span className="text-[11px] text-muted-text mr-1 select-none whitespace-nowrap">
                              {timeLabel}
                            </span>
                          )}
                          {canReply && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (reactionBarMessageId === m.id) {
                                    setReactionBarState(null);
                                  } else {
                                    openReactionBar(
                                      m.id,
                                      true,
                                      e.currentTarget.getBoundingClientRect(),
                                      { x: e.clientX, y: e.clientY }
                                    );
                                  }
                                }}
                                title={t("chat.react")}
                                aria-label={t("chat.react")}
                                className="p-1.5 rounded-full text-muted-text hover:text-text hover:bg-background transition-colors"
                              >
                                <SmilePlus className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleStartReply(m);
                                }}
                                title={t("chat.reply")}
                                aria-label={t("chat.reply")}
                                className="p-1.5 rounded-full text-muted-text hover:text-text hover:bg-background transition-colors"
                              >
                                <Reply className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      )}

                      <div className="relative flex flex-col min-w-0 max-w-full">
                        <div
                          data-message-bubble="true"
                          onClick={() => {
                            if (suppressBubbleClickRef.current) return;
                            setReactionBarState(null);
                            setActiveMessageId((prev) =>
                              prev === m.id ? null : m.id
                            );
                          }}
                          onDoubleClick={(e) => {
                            if (!canReply) return;
                            e.stopPropagation();
                            window.getSelection()?.removeAllRanges();
                            void handleToggleReaction(m, LIKE_EMOJI);
                          }}
                          onContextMenu={(e) => {
                            if (!canReply) return;
                            if (
                              longPressTriggeredRef.current ||
                              longPressTimerRef.current !== null ||
                              reactionBarMessageId === m.id
                            ) {
                              e.preventDefault();
                            }
                          }}
                          className={`min-w-0 max-w-full cursor-pointer select-none sm:select-text transition-all ${
                            isStackImages ? "overflow-visible" : "overflow-hidden"
                          } ${
                            isStackWithText
                              ? `flex flex-col gap-1.5 ${
                                  isOwner ? "items-end" : "items-start"
                                } ${status === "failed" ? "opacity-45" : ""}`
                              : isCardWithText
                              ? `${bubbleRadiusClass} ${
                                  highlightedMessageId === m.id
                                    ? "ring-[1.5px] ring-accent"
                                    : ""
                                } ${
                                  m.images!.length === 1
                                    ? "w-fit max-w-[min(100%,260px)] sm:max-w-[min(100%,300px)]"
                                    : "w-[260px] sm:w-[300px] max-w-full"
                                } ${
                                  isOwner
                                    ? status === "failed"
                                      ? "bg-primary text-primary-text opacity-45"
                                      : "bg-primary text-primary-text"
                                    : "bg-background-click text-text"
                                }`
                              : isMediaOnly
                              ? `${bubbleRadiusClass} ${
                                  highlightedMessageId === m.id
                                    ? "ring-[1.5px] ring-accent"
                                    : ""
                                } ${status === "failed" ? "opacity-45" : ""}`
                              : `whitespace-pre-wrap break-words [overflow-wrap:anywhere] px-3.5 py-2 ${bubbleRadiusClass} ${
                                  highlightedMessageId === m.id
                                    ? "ring-[1.5px] ring-accent"
                                    : ""
                                } ${
                                  isOwner
                                    ? status === "failed"
                                      ? "bg-primary text-primary-text opacity-45"
                                      : "bg-primary text-primary-text"
                                    : "bg-background-click text-text"
                                }`
                          }`}
                        >
                          {hasImages && (
                            isStackImages ? (() => {
                              const VISIBLE_STACK = 4;
                              const visibleImgs = m.images!.slice(0, VISIBLE_STACK);
                              const hiddenCount = m.images!.length - VISIBLE_STACK;
                              return (
                                <div
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openLightboxFor(m.id, 0, m.images![0]);
                                  }}
                                  className="relative inline-flex items-center cursor-zoom-in py-1.5 pr-1"
                                >
                                  {visibleImgs.map((imgUrl, imgIdx) => {
                                    const isFront = imgIdx === 0;
                                    const isLastVisible = imgIdx === visibleImgs.length - 1;
                                    return (
                                      <div
                                        key={`${m.id}-img-${imgIdx}`}
                                        style={{
                                          zIndex: VISIBLE_STACK - imgIdx,
                                          transform: isFront
                                            ? undefined
                                            : `scale(${Math.max(0.82, 1 - imgIdx * 0.06)})`,
                                        }}
                                        className={`relative w-28 h-28 sm:w-32 sm:h-32 flex-none rounded-xl overflow-hidden ring-2 ring-surface transition-transform ${
                                          isFront
                                            ? "shadow-[0_10px_24px_rgba(0,0,0,0.32)]"
                                            : "-ml-20 sm:-ml-24 shadow-md"
                                        }`}
                                      >
                                        <img
                                          src={imgUrl}
                                          alt={m.text || t("chat.imageLabel")}
                                          loading={index >= messages.length - 6 ? "eager" : "lazy"}
                                          onLoad={handleChatImageLoad}
                                          style={
                                            isFront
                                              ? undefined
                                              : {
                                                  filter: `blur(${imgIdx * 1.1}px) brightness(${Math.max(
                                                    0.62,
                                                    1 - imgIdx * 0.14
                                                  )})`,
                                                }
                                          }
                                          className="w-full h-full object-cover block"
                                        />
                                        {isLastVisible && hiddenCount > 0 && (
                                          <div className="absolute inset-y-0 right-0 w-10 bg-black/45 flex items-center justify-center">
                                            <span className="text-white text-sm font-bold drop-shadow">
                                              +{hiddenCount}
                                            </span>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              );
                            })() : (
                              <div
                                className={
                                  m.images!.length === 1
                                    ? "flex flex-col max-w-full"
                                    : isCardWithText
                                    ? "grid grid-cols-2 gap-[2px] w-full"
                                    : "grid grid-cols-2 gap-1 w-[260px] sm:w-[300px] max-w-full"
                                }
                              >
                                {m.images!.map((imgUrl, imgIdx) => {
                                  const isWideThreeLead =
                                    m.images!.length === 3 && imgIdx === 0;
                                  return (
                                    <div
                                      key={`${m.id}-img-${imgIdx}`}
                                      className={`relative max-w-full ${
                                        isWideThreeLead ? "col-span-2" : ""
                                      }`}
                                    >
                                      <img
                                        src={imgUrl}
                                        alt={
                                          m.text ||
                                          (m.type === "GIF"
                                            ? t("chat.gifLabel")
                                            : t("chat.imageLabel"))
                                        }
                                        loading={index >= messages.length - 6 ? "eager" : "lazy"}
                                        onLoad={handleChatImageLoad}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openLightboxFor(m.id, imgIdx, imgUrl);
                                        }}
                                        className={
                                          m.images!.length === 1
                                            ? isCardWithText
                                              ? "max-w-full w-auto h-auto max-h-[320px] object-contain cursor-zoom-in block mx-auto"
                                              : "max-w-[min(100%,260px)] sm:max-w-[min(100%,300px)] max-h-[300px] w-auto h-auto object-contain rounded-xl cursor-zoom-in block"
                                            : isCardWithText
                                            ? `w-full ${
                                                isWideThreeLead
                                                  ? "aspect-[16/10]"
                                                  : "aspect-square"
                                              } object-cover cursor-zoom-in block`
                                            : `w-full ${
                                                isWideThreeLead
                                                  ? "aspect-[16/10]"
                                                  : "aspect-square"
                                              } object-cover rounded-lg cursor-zoom-in block`
                                        }
                                      />
                                      {m.type === "GIF" && (
                                        <span className="pointer-events-none absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/60 text-white text-[10px] font-bold tracking-wide leading-none">
                                          GIF
                                        </span>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )
                          )}
                          {isCardWithText ? (
                            <div className="px-3 py-2 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                              {m.text}
                            </div>
                          ) : isStackWithText ? (
                            <div
                              className={`px-3.5 py-2 whitespace-pre-wrap break-words [overflow-wrap:anywhere] max-w-full ${
                                highlightedMessageId === m.id
                                  ? "ring-[1.5px] ring-accent"
                                  : ""
                              } ${
                                isOwner
                                  ? "rounded-[18px] rounded-tr-[6px] bg-primary text-primary-text"
                                  : "rounded-[18px] rounded-tl-[6px] bg-background-click text-text"
                              }`}
                            >
                              {m.text}
                            </div>
                          ) : (
                            m.text
                          )}
                        </div>

                        {reactionEntries.length > 0 && (
                          <div
                            data-reaction-ui="true"
                            className={`relative z-20 -mt-2 flex flex-wrap gap-1 ${
                              isOwner
                                ? "self-start justify-start ml-1"
                                : "self-end justify-end mr-1"
                            }`}
                          >
                            {reactionEntries.map(([emoji, userIds]) => {
                              const reactedByMe =
                                owner_id != null &&
                                userIds.some((uid) => Number(uid) === Number(owner_id));
                              const reactorNames = userIds
                                .map((uid) =>
                                  owner_id != null && Number(uid) === Number(owner_id)
                                    ? getLocale() === "vi"
                                      ? "Bạn"
                                      : "You"
                                    : getMemberName(uid)
                                )
                                .filter(Boolean)
                                .join(", ");
                              return (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleToggleReaction(m, emoji);
                                  }}
                                  title={reactorNames || undefined}
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-xs border shadow-sm transition-colors ${
                                    reactedByMe
                                      ? "border-primary bg-surface text-text font-medium"
                                      : "border-border bg-surface text-muted-text hover:bg-background"
                                  }`}
                                >
                                  <span className="leading-none">{emoji}</span>
                                  {userIds.length > 1 && (
                                    <span className="text-[11px] leading-none">
                                      {userIds.length}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {!isOwner && (
                        <div
                          data-reaction-ui="true"
                          className={`flex items-center gap-0.5 flex-none transition-all ${
                            isActive || isReactionBarOpen
                              ? "opacity-100"
                              : "opacity-0 group-hover/msg:opacity-100 focus-within:opacity-100"
                          }`}
                        >
                          {canReply && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleStartReply(m);
                                }}
                                title={t("chat.reply")}
                                aria-label={t("chat.reply")}
                                className="p-1.5 rounded-full text-muted-text hover:text-text hover:bg-background transition-colors"
                              >
                                <Reply className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (reactionBarMessageId === m.id) {
                                    setReactionBarState(null);
                                  } else {
                                    openReactionBar(
                                      m.id,
                                      false,
                                      e.currentTarget.getBoundingClientRect(),
                                      { x: e.clientX, y: e.clientY }
                                    );
                                  }
                                }}
                                title={t("chat.react")}
                                aria-label={t("chat.react")}
                                className="p-1.5 rounded-full text-muted-text hover:text-text hover:bg-background transition-colors"
                              >
                                <SmilePlus className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          {status === "sent" && timeLabel && (
                            <span className="text-[11px] text-muted-text ml-1 select-none whitespace-nowrap">
                              {timeLabel}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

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
                          seenCount === 0 ? (
                            <span className="text-muted-text">
                              {t("chat.delivered")}
                            </span>
                          ) : !isGroupChat ? (
                            <span className="relative group/seen text-muted-text cursor-default">
                              {t("chat.seen")}
                              {seenReaders[0] && (
                                <span className="pointer-events-none absolute bottom-full right-0 mb-1.5 whitespace-nowrap px-2.5 py-1.5 rounded-lg bg-text text-surface text-xs font-medium shadow-lg opacity-0 group-hover/seen:opacity-100 transition-opacity z-30">
                                  {formatReaderLine(seenReaders[0])}
                                </span>
                              )}
                            </span>
                          ) : otherMemberIds.length > 0 &&
                            seenCount >= otherMemberIds.length ? (
                            <span className="relative group/seen text-muted-text cursor-default">
                              {t("chat.seenByEveryone")}
                              <span className="pointer-events-none absolute bottom-full right-0 mb-1.5 flex flex-col gap-0.5 whitespace-nowrap px-2.5 py-1.5 rounded-lg bg-text text-surface text-xs font-medium shadow-lg opacity-0 group-hover/seen:opacity-100 transition-opacity z-30">
                                {seenReaders.map((reader) => (
                                  <span key={reader.userId}>
                                    {formatReaderLine(reader)}
                                  </span>
                                ))}
                              </span>
                            </span>
                          ) : seenCount > 3 ? (
                            <div className="inline-flex items-center gap-1">
                              <div className="flex items-center -space-x-1">
                                {seenReaders.slice(0, 6).map((reader) => (
                                  <div
                                    key={reader.userId}
                                    className="relative group/seen rounded-full ring-1 ring-surface cursor-default hover:z-10"
                                  >
                                    <UserAvatar
                                      src={reader.avatar}
                                      name={reader.name}
                                      sizeClassName="w-4 h-4"
                                      textClassName="text-[9px]"
                                    />
                                    <span className="pointer-events-none absolute bottom-full right-0 mb-1.5 whitespace-nowrap px-2.5 py-1.5 rounded-lg bg-text text-surface text-xs font-medium shadow-lg opacity-0 group-hover/seen:opacity-100 transition-opacity z-30">
                                      {formatReaderLine(reader)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                              {seenReaders.length > 6 && (
                                <span className="relative group/seen text-[11px] text-muted-text cursor-default">
                                  +{seenReaders.length - 6}
                                  <span className="pointer-events-none absolute bottom-full right-0 mb-1.5 flex flex-col gap-0.5 whitespace-nowrap px-2.5 py-1.5 rounded-lg bg-text text-surface text-xs font-medium shadow-lg opacity-0 group-hover/seen:opacity-100 transition-opacity z-30">
                                    {seenReaders.slice(6).map((reader) => (
                                      <span key={reader.userId}>
                                        {formatReaderLine(reader)}
                                      </span>
                                    ))}
                                  </span>
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="relative group/seen text-muted-text cursor-default">
                              {seenReaderNames}
                              <span className="pointer-events-none absolute bottom-full right-0 mb-1.5 flex flex-col gap-0.5 whitespace-nowrap px-2.5 py-1.5 rounded-lg bg-text text-surface text-xs font-medium shadow-lg opacity-0 group-hover/seen:opacity-100 transition-opacity z-30">
                                {seenReaders.map((reader) => (
                                  <span key={reader.userId}>
                                    {formatReaderLine(reader)}
                                  </span>
                                ))}
                              </span>
                            </span>
                          )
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

      <div className="relative border-t border-border flex flex-col">
        <div
          data-emoji-input="true"
          className={
            showInputEmojiPicker
              ? "absolute bottom-full left-3 mb-2 z-40 shadow-xl rounded-xl overflow-hidden"
              : "hidden"
          }
        >
          <EmojiPicker onSelect={handleInsertEmoji} />
        </div>
        {showGifPicker && (
          <div
            data-gif-input="true"
            className="absolute bottom-full left-3 mb-2 z-40"
          >
            <GifPicker
              isOpen={showGifPicker}
              onSelect={(gif) => handleSendGif(gif.url)}
            />
          </div>
        )}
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
                {formatMessagePreview(replyingTo)}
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
        {pendingImages.length > 0 && (
          <div className="px-3 pt-2.5 pb-1 flex flex-col gap-1.5 bg-surface">
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              {pendingImages.map((item) => (
                <div key={item.id} className="relative flex-none">
                  <img
                    src={item.previewUrl}
                    alt={item.file.name}
                    className="w-14 h-14 rounded-lg object-cover border border-border"
                  />
                  <button
                    type="button"
                    onClick={() => removePendingImage(item.id)}
                    title={t("common.cancel")}
                    aria-label={t("common.cancel")}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-surface border border-border text-text flex items-center justify-center shadow hover:bg-background"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
              {pendingImages.length < MAX_CHAT_IMAGES_PER_MESSAGE && (
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  title={t("chat.sendImage")}
                  aria-label={t("chat.sendImage")}
                  className="w-14 h-14 rounded-lg border border-dashed border-border text-muted-text hover:text-text hover:bg-background flex items-center justify-center flex-none transition-colors"
                >
                  <Plus className="w-5 h-5" />
                </button>
              )}
            </div>
            <span className="text-[11px] text-muted-text">
              {t("chat.imageFormatHint", {
                max: String(MAX_CHAT_IMAGES_PER_MESSAGE),
              })}
            </span>
          </div>
        )}
        {imageError && (
          <div className="mx-3 mt-2 px-2.5 py-1.5 rounded-md bg-red-500/10 border border-red-500/30 flex items-center justify-between gap-2 text-xs text-red-500">
            <span className="flex items-center gap-1.5 min-w-0">
              <AlertCircle className="w-3.5 h-3.5 flex-none" />
              <span>{imageError}</span>
            </span>
            <button
              type="button"
              onClick={() => setImageError(null)}
              aria-label={t("common.close")}
              className="p-0.5 rounded hover:bg-red-500/15 flex-none"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        <input
          ref={imageInputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={(e) => {
            handleSelectImageFiles(e.target.files);
            e.target.value = "";
          }}
          className="hidden"
        />
        <div className="p-3 flex items-end gap-1.5">
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            title={t("chat.sendImage")}
            aria-label={t("chat.sendImage")}
            className="p-2 rounded-full text-muted-text hover:text-text hover:bg-background transition-colors flex-none"
          >
            <ImagePlus className="w-5 h-5" />
          </button>
          <button
            type="button"
            data-emoji-input="true"
            onClick={(e) => {
              e.stopPropagation();
              setReactionBarState(null);
              setShowGifPicker(false);
              setShowInputEmojiPicker((prev) => !prev);
            }}
            title={t("chat.emoji")}
            aria-label={t("chat.emoji")}
            aria-pressed={showInputEmojiPicker}
            className={`p-2 rounded-full transition-colors flex-none ${
              showInputEmojiPicker
                ? "bg-background text-primary"
                : "text-muted-text hover:text-text hover:bg-background"
            }`}
          >
            <Smile className="w-5 h-5" />
          </button>
          <button
            type="button"
            data-gif-input="true"
            onClick={(e) => {
              e.stopPropagation();
              setReactionBarState(null);
              setShowInputEmojiPicker(false);
              setShowGifPicker((prev) => !prev);
            }}
            title={t("chat.sendGif")}
            aria-label={t("chat.sendGif")}
            aria-pressed={showGifPicker}
            className={`mb-1 px-1.5 py-1 rounded-md text-[11px] font-bold tracking-tight border transition-colors flex-none ${
              showGifPicker
                ? "border-primary bg-background text-primary"
                : "border-border text-muted-text hover:text-text hover:bg-background"
            }`}
          >
            GIF
          </button>
          <div className="relative flex-1 min-w-0">
            <textarea
              ref={inputRef}
              rows={1}
              value={message}
              maxLength={MAX_MESSAGE_LENGTH}
              placeholder={t("chat.placeholder")}
              onChange={(e) => handleInputChange(e.target.value)}
              onPaste={(e) => {
                const items = e.clipboardData?.items;
                if (!items) return;
                const pastedFiles: File[] = [];
                for (let i = 0; i < items.length; i++) {
                  const item = items[i];
                  if (item.kind === "file") {
                    const pastedFile = item.getAsFile();
                    if (pastedFile) {
                      pastedFiles.push(pastedFile);
                    }
                  }
                }
                if (pastedFiles.length > 0) {
                  e.preventDefault();
                  handleSelectImageFiles(pastedFiles);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  setShowInputEmojiPicker(false);
                  handleSend();
                } else if (e.key === "Escape" && replyingTo) {
                  setReplyingTo(null);
                }
              }}
              className="block w-full px-3 py-2 leading-5 rounded-md border border-border bg-surface text-text placeholder:text-muted-text text-base sm:text-sm outline-none resize-none max-h-36 break-words [overflow-wrap:anywhere]"
            />
            {message.length >= Math.floor(MAX_MESSAGE_LENGTH * 0.8) && (
              <span
                className={`pointer-events-none absolute right-2.5 -top-5 text-[11px] font-medium ${
                  message.length >= MAX_MESSAGE_LENGTH
                    ? "text-red-500"
                    : "text-muted-text"
                }`}
              >
                {message.length}/{MAX_MESSAGE_LENGTH}
              </span>
            )}
          </div>
          {message.trim() || pendingImages.length > 0 ? (
            <button
              type="button"
              disabled={!message.trim() && pendingImages.length === 0}
              onClick={() => {
                setShowInputEmojiPicker(false);
                handleSend();
              }}
              aria-label={t("chat.send")}
              className="p-2 rounded-full transition-colors disabled:opacity-50"
            >
              <Send size={20} className="text-primary" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSendQuickEmoji}
              title={t("chat.sendQuickEmoji", { emoji: quickEmoji })}
              aria-label={t("chat.sendQuickEmoji", { emoji: quickEmoji })}
              className="w-9 h-9 rounded-full flex items-center justify-center text-xl leading-none hover:bg-background active:scale-95 transition-all flex-none"
            >
              {quickEmoji}
            </button>
          )}
        </div>
      </div>

      {reactionBarState && (() => {
        const targetMsg = messageById.get(reactionBarState.messageId);
        if (!targetMsg) return null;
        return (
          <div
            data-reaction-ui="true"
            onClick={(e) => e.stopPropagation()}
            style={{ top: reactionBarState.top, left: reactionBarState.left }}
            className="fixed z-40 flex items-center gap-0.5 px-1.5 py-1 rounded-full border border-border bg-surface shadow-lg"
          >
            {QUICK_REACTIONS.map((emoji) => {
              const reacted = (targetMsg.reactions?.[emoji] ?? []).some(
                (uid) => owner_id != null && Number(uid) === Number(owner_id)
              );
              return (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    setReactionBarState(null);
                    setActiveMessageId(null);
                    void handleToggleReaction(targetMsg, emoji);
                  }}
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-base transition-transform hover:scale-125 ${
                    reacted ? "bg-primary/15" : "hover:bg-background"
                  }`}
                >
                  {emoji}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setReactionBarState(null);
                setReactionPickerMessageId(targetMsg.id);
              }}
              title={t("chat.moreReactions")}
              aria-label={t("chat.moreReactions")}
              className="w-7 h-7 rounded-full flex items-center justify-center text-muted-text hover:text-text hover:bg-background transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        );
      })()}

      <div
        className={
          reactionPickerMessageId
            ? "fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4"
            : "hidden"
        }
        onClick={() => setReactionPickerMessageId(null)}
      >
        <div
          data-reaction-ui="true"
          className="shadow-2xl rounded-xl overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <EmojiPicker
            onSelect={(emoji) => {
              if (!reactionPickerMessageId) return;
              const target = messageById.get(reactionPickerMessageId);
              setReactionPickerMessageId(null);
              setActiveMessageId(null);
              if (target) {
                void handleToggleReaction(target, emoji);
              }
            }}
          />
        </div>
      </div>

      {lightboxIndex != null && conversationImages[lightboxIndex] && (() => {
        const currentImg = conversationImages[lightboxIndex];
        const hasPrev = lightboxIndex > 0;
        const hasNext = lightboxIndex < conversationImages.length - 1;
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
            onClick={() => setLightboxIndex(null)}
          >
            <div className="absolute top-4 left-4 text-xs font-medium text-white/85 bg-white/15 px-2.5 py-1 rounded-full select-none">
              {lightboxIndex + 1} / {conversationImages.length}
            </div>
            <div className="absolute top-4 right-4 flex items-center gap-2">
              <a
                href={currentImg.url}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                title={t("chat.openOriginal")}
                aria-label={t("chat.openOriginal")}
                className="p-2 rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors"
              >
                <ExternalLink className="w-5 h-5" />
              </a>
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                title={t("common.close")}
                aria-label={t("common.close")}
                className="p-2 rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {hasPrev && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIndex((prev) => (prev != null && prev > 0 ? prev - 1 : prev));
                }}
                aria-label="Ảnh cũ hơn"
                title="Ảnh cũ hơn (←)"
                className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}

            <div
              className="flex flex-col items-center gap-2 max-w-[88vw] max-h-[88vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={currentImg.url}
                alt={currentImg.caption || t("chat.imageLabel")}
                className="max-w-[88vw] max-h-[82vh] object-contain rounded-lg shadow-2xl"
              />
              {currentImg.caption && (
                <p className="text-sm text-white/90 text-center max-w-xl line-clamp-2 px-3">
                  {currentImg.caption}
                </p>
              )}
            </div>

            {hasNext && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIndex((prev) =>
                    prev != null && prev < conversationImages.length - 1 ? prev + 1 : prev
                  );
                }}
                aria-label="Ảnh mới hơn"
                title="Ảnh mới hơn (→)"
                className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}
          </div>
        );
      })()}
    </div>
  );
}