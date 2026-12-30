import { useCallback, useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { t } from "../../../i18n";
import type { GifItem } from "../api";
import { searchGifs } from "../services/chat.service";

type Props = {
  isOpen: boolean;
  onSelect: (gif: GifItem) => void;
};

const GIF_PAGE_SIZE = 20;

export default function GifPicker({ isOpen, onSelect }: Props) {
  const [query, setQuery] = useState("");
  const [gifs, setGifs] = useState<GifItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextOffset, setNextOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const loadingMoreRef = useRef(false);
  const activeQueryRef = useRef(query);
  activeQueryRef.current = query;

  useEffect(() => {
    if (!isOpen) return;
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    setLoading(true);
    setLoadingMore(false);
    loadingMoreRef.current = false;
    setError(null);
    setHasMore(false);
    setNextOffset(0);
    if (listRef.current) {
      listRef.current.scrollTop = 0;
    }

    const delay = query.trim() ? 300 : 0;
    const timer = setTimeout(() => {
      searchGifs(query, { limit: GIF_PAGE_SIZE, offset: 0 })
        .then((res) => {
          if (cancelled) return;
          setGifs(res.gifs ?? []);
          setHasMore(Boolean(res.hasMore));
          setNextOffset(res.nextOffset ?? 0);
        })
        .catch((err: any) => {
          if (cancelled) return;
          const msg = err?.response?.data?.message;
          setError(
            typeof msg === "string" && msg.trim() ? msg : t("common.error")
          );
          setGifs([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, delay);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, query]);

  const loadMore = useCallback(() => {
    if (!isOpen || loading || !hasMore || loadingMoreRef.current) return;

    const targetQuery = activeQueryRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);

    searchGifs(targetQuery, { limit: GIF_PAGE_SIZE, offset: nextOffset })
      .then((res) => {
        if (activeQueryRef.current !== targetQuery) return;
        setGifs((prev) => {
          const existingIds = new Set(prev.map((item) => item.id));
          const uniqueNext = (res.gifs ?? []).filter(
            (item) => !existingIds.has(item.id)
          );
          return uniqueNext.length > 0 ? [...prev, ...uniqueNext] : prev;
        });
        setHasMore(Boolean(res.hasMore));
        setNextOffset(res.nextOffset ?? nextOffset);
      })
      .catch(() => {
        // ignore load-more errors silently
      })
      .finally(() => {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      });
  }, [isOpen, loading, hasMore, nextOffset]);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el || loading || !hasMore || loadingMoreRef.current) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 120) {
      loadMore();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="w-[310px] sm:w-[340px] h-[380px] flex flex-col rounded-xl border border-border bg-surface shadow-xl overflow-hidden">
      <div className="p-2.5 border-b border-border flex-none">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-text" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("chat.gifSearchPlaceholder")}
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-border bg-background text-text placeholder:text-muted-text text-sm outline-none focus:border-primary"
          />
        </div>
      </div>

      <div
        ref={listRef}
        onScroll={handleScroll}
        className="flex-1 min-h-0 overflow-y-auto p-2"
      >
        {loading ? (
          <div className="h-full flex items-center justify-center text-xs text-muted-text">
            {t("common.loading")}
          </div>
        ) : error ? (
          <div className="h-full flex items-center justify-center text-xs text-red-500 text-center px-4">
            {error}
          </div>
        ) : gifs.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-muted-text text-center px-4">
            {t("chat.gifEmpty")}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-1.5">
              {gifs.map((gif) => (
                <button
                  key={gif.id}
                  type="button"
                  onClick={() => onSelect(gif)}
                  title={gif.title || "GIF"}
                  className="group relative aspect-[4/3] w-full rounded-lg overflow-hidden bg-background hover:ring-2 hover:ring-primary transition-all"
                >
                  <img
                    src={gif.previewUrl}
                    alt={gif.title || "GIF"}
                    loading="lazy"
                    className="w-full h-full object-cover block group-hover:scale-105 transition-transform duration-150"
                  />
                </button>
              ))}
            </div>
            {loadingMore && (
              <div className="py-2 text-center text-xs text-muted-text">
                {t("common.loading")}
              </div>
            )}
          </>
        )}
      </div>

      <div className="px-2.5 py-1 border-t border-border text-[10px] text-muted-text text-right flex-none select-none">
        Powered by GIPHY
      </div>
    </div>
  );
}
