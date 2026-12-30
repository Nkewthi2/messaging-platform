const MAX_DIMENSION = 1600;
const WEBP_QUALITY = 0.82;
const SKIP_IF_ALREADY_WEBP_UNDER_BYTES = 150 * 1024;

const replaceExtensionWithWebp = (filename: string): string => {
  const dotIdx = filename.lastIndexOf(".");
  const base = dotIdx > 0 ? filename.slice(0, dotIdx) : filename || "image";
  return `${base}.webp`;
};

const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });

const canvasToBlob = (
  canvas: HTMLCanvasElement,
  type: string,
  quality: number
): Promise<Blob | null> =>
  new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });

/**
 * Compresses and resizes chat images to WebP on the client before upload.
 * - Preserves animated GIFs unchanged.
 * - Caps longest edge at 1600px without upscaling smaller images.
 * - Falls back to the original file if compression fails or doesn't save space.
 */
export const compressChatImage = async (file: File): Promise<File> => {
  const mime = (file.type || "").toLowerCase();

  // Keep GIFs untouched so animations are preserved
  if (mime === "image/gif") {
    return file;
  }

  // Skip already-small WebP files
  if (mime === "image/webp" && file.size <= SKIP_IF_ALREADY_WEBP_UNDER_BYTES) {
    return file;
  }

  if (typeof document === "undefined") {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const { naturalWidth: origW, naturalHeight: origH } = img;
    if (!origW || !origH) {
      return file;
    }

    const longestSide = Math.max(origW, origH);
    const scale = longestSide > MAX_DIMENSION ? MAX_DIMENSION / longestSide : 1;
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return file;
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);

    const webpBlob = await canvasToBlob(canvas, "image/webp", WEBP_QUALITY);
    if (!webpBlob || webpBlob.size === 0) {
      return file;
    }

    // Only replace with compressed file if it actually reduces size (or resized dimensions)
    if (webpBlob.size >= file.size && scale === 1) {
      return file;
    }

    return new File([webpBlob], replaceExtensionWithWebp(file.name), {
      type: "image/webp",
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
};
