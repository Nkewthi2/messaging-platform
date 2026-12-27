import { useEffect, useRef, useState } from "react";
import { X, ZoomIn, ZoomOut } from "lucide-react";
import { t } from "../i18n";

type Props = {
  imageSrc: string | null;
  onCancel: () => void;
  onConfirm: (croppedDataUrl: string) => void;
};

const VIEWPORT_SIZE = 280;
const CROP_SIZE = 240;
const OUTPUT_SIZE = 256;

export default function AvatarCropModal({
  imageSrc,
  onCancel,
  onConfirm,
}: Props) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragState = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({
    dragging: false,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });

  useEffect(() => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setNaturalSize(null);

    if (!imageSrc) return;

    let cancelled = false;
    const probe = new Image();
    probe.onload = () => {
      if (!cancelled && probe.naturalWidth > 0 && probe.naturalHeight > 0) {
        setNaturalSize({ w: probe.naturalWidth, h: probe.naturalHeight });
      }
    };
    probe.src = imageSrc;

    return () => {
      cancelled = true;
    };
  }, [imageSrc]);

  if (!imageSrc) return null;

  const baseScale = naturalSize
    ? Math.max(CROP_SIZE / naturalSize.w, CROP_SIZE / naturalSize.h)
    : 1;
  const effectiveScale = baseScale * zoom;
  const dispW = naturalSize ? naturalSize.w * effectiveScale : CROP_SIZE;
  const dispH = naturalSize ? naturalSize.h * effectiveScale : CROP_SIZE;

  const clampOffset = (x: number, y: number, targetZoom = zoom) => {
    if (!naturalSize) return { x: 0, y: 0 };
    const scale = baseScale * targetZoom;
    const w = naturalSize.w * scale;
    const h = naturalSize.h * scale;
    const maxX = Math.max(0, (w - CROP_SIZE) / 2);
    const maxY = Math.max(0, (h - CROP_SIZE) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, x)),
      y: Math.min(maxY, Math.max(-maxY, y)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragState.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState.current.dragging) return;
    const dx = e.clientX - dragState.current.startX;
    const dy = e.clientY - dragState.current.startY;
    setOffset(
      clampOffset(dragState.current.originX + dx, dragState.current.originY + dy)
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragState.current.dragging) {
      dragState.current.dragging = false;
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleZoomChange = (nextZoom: number) => {
    const clampedZoom = Math.min(3, Math.max(1, nextZoom));
    setZoom(clampedZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, clampedZoom));
  };

  const handleConfirm = () => {
    const img = imgRef.current;
    if (!img || !naturalSize) return;

    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const cropX = (dispW - CROP_SIZE) / 2 - offset.x;
    const cropY = (dispH - CROP_SIZE) / 2 - offset.y;

    const sx = cropX / effectiveScale;
    const sy = cropY / effectiveScale;
    const sSize = CROP_SIZE / effectiveScale;

    ctx.clearRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    ctx.save();
    ctx.beginPath();
    ctx.arc(OUTPUT_SIZE / 2, OUTPUT_SIZE / 2, OUTPUT_SIZE / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();

    ctx.drawImage(img, sx, sy, sSize, sSize, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    ctx.restore();

    const dataUrl = canvas.toDataURL("image/webp", 0.88);
    onConfirm(dataUrl);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-2xl border border-border bg-surface p-4 sm:p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-semibold text-text">
            Cắt ảnh đại diện
          </h3>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t("common.close")}
            className="p-1 rounded-md text-muted-text hover:bg-background"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-muted-text mb-3">
          Kéo ảnh để chọn vị trí và dùng thanh trượt để phóng to / thu nhỏ.
        </p>

        <div className="flex justify-center">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={(e) => {
              e.preventDefault();
              handleZoomChange(zoom + (e.deltaY < 0 ? 0.1 : -0.1));
            }}
            style={{ width: VIEWPORT_SIZE, height: VIEWPORT_SIZE }}
            className="relative overflow-hidden rounded-xl bg-black select-none touch-none cursor-grab active:cursor-grabbing"
          >
            <img
              ref={imgRef}
              src={imageSrc}
              alt="Cắt ảnh đại diện"
              draggable={false}
              onLoad={(e) => {
                const target = e.currentTarget;
                if (target.naturalWidth > 0 && target.naturalHeight > 0) {
                  setNaturalSize((prev) =>
                    prev ?? { w: target.naturalWidth, h: target.naturalHeight }
                  );
                }
              }}
              style={{
                width: dispW,
                height: dispH,
                left: VIEWPORT_SIZE / 2 - dispW / 2 + offset.x,
                top: VIEWPORT_SIZE / 2 - dispH / 2 + offset.y,
              }}
              className="absolute max-w-none pointer-events-none"
            />

            <div
              style={{
                width: CROP_SIZE,
                height: CROP_SIZE,
                left: (VIEWPORT_SIZE - CROP_SIZE) / 2,
                top: (VIEWPORT_SIZE - CROP_SIZE) / 2,
                boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.55)",
              }}
              className="absolute rounded-full border-2 border-white/90 pointer-events-none"
            />
          </div>
        </div>

        <div className="flex items-center gap-3 mt-4">
          <ZoomOut className="w-4 h-4 text-muted-text flex-none" />
          <input
            type="range"
            min={1}
            max={3}
            step={0.05}
            value={zoom}
            onChange={(e) => handleZoomChange(Number(e.target.value))}
            aria-label="Phóng to ảnh"
            className="flex-1 accent-blue-500"
          />
          <ZoomIn className="w-4 h-4 text-muted-text flex-none" />
        </div>

        <div className="flex justify-end gap-2 mt-5">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg border border-border text-sm text-text hover:bg-background transition-colors"
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            disabled={!naturalSize}
            onClick={handleConfirm}
            className="px-4 py-2 rounded-lg bg-primary text-primary-text text-sm font-medium disabled:opacity-50"
          >
            Áp dụng
          </button>
        </div>
      </div>
    </div>
  );
}
