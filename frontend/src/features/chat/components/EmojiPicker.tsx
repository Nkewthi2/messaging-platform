import { memo, useEffect, useRef } from "react";
import data from "@emoji-mart/data";
import { Picker, init } from "emoji-mart";

type Props = {
  onSelect: (emoji: string) => void;
};

let initialized = false;
const ensureInitialized = () => {
  if (initialized) return;
  initialized = true;
  void init({ data });
};

// Warm up emoji-mart search index during browser idle time on page load
if (typeof window !== "undefined") {
  const schedule =
    (window as Window & { requestIdleCallback?: (cb: () => void) => number })
      .requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 200));
  schedule(ensureInitialized);
}

const detectTheme = (): "light" | "dark" => {
  if (typeof document === "undefined") return "light";
  const root = document.documentElement;
  if (
    root.classList.contains("dark") ||
    root.getAttribute("data-theme") === "dark" ||
    root.getAttribute("data-theme") === "black"
  ) {
    return "dark";
  }
  return "light";
};

function EmojiPickerComponent({ onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    ensureInitialized();
    container.innerHTML = "";

    let currentTheme = detectTheme();
    const picker = new Picker({
      data,
      set: "native",
      theme: currentTheme,
      autoFocus: false,
      previewPosition: "none",
      skinTonePosition: "none",
      navPosition: "bottom",
      onEmojiSelect: (emoji: { native?: string }) => {
        if (emoji?.native) {
          onSelectRef.current(emoji.native);
        }
      },
    });

    container.appendChild(picker as unknown as Node);

    const observer = new MutationObserver(() => {
      const nextTheme = detectTheme();
      if (nextTheme !== currentTheme) {
        currentTheme = nextTheme;
        picker.update({ theme: nextTheme });
      }
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme"],
    });

    return () => {
      observer.disconnect();
      container.innerHTML = "";
    };
  }, []);

  return <div ref={containerRef} />;
}

const EmojiPicker = memo(EmojiPickerComponent);
export default EmojiPicker;
