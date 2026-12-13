import type { Area } from "react-easy-crop";

// Avatars are shown at 88px at most; 512px leaves room for retina screens.
export const AVATAR_SIZE = 512;
// The original is only read in the browser, so it may be larger than the
// 1 MB upload limit; the cropped result is far smaller.
export const MAX_SOURCE_SIZE = 20 * 1024 * 1024;

export const validateAvatarSource = (file: File): void => {
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
    throw new Error("Choose a photo (JPEG, PNG, WebP, GIF or AVIF).");
  }
  if (file.size === 0 || file.size > MAX_SOURCE_SIZE) {
    throw new Error("Choose a photo up to 20 MB.");
  }
};

export const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("This photo couldn't be read. Try a JPEG or PNG."));
    image.src = src;
  });

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

// Draws the selected square onto a fresh canvas. Re-encoding drops the
// original's metadata, such as the GPS position a phone photo carries.
export const cropAvatar = async (image: HTMLImageElement, area: Area): Promise<Blob> => {
  const canvas = document.createElement("canvas");
  const size = Math.min(AVATAR_SIZE, Math.round(area.width));
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser couldn't crop this photo.");
  context.imageSmoothingQuality = "high";
  // Transparent PNGs get a white background instead of turning black as JPEG.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, size, size);
  context.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, size, size);

  // Browsers without WebP encoding silently return PNG, so check the type.
  const webp = await toBlob(canvas, "image/webp", 0.9);
  if (webp?.type === "image/webp") return webp;
  const jpeg = await toBlob(canvas, "image/jpeg", 0.9);
  if (jpeg?.type === "image/jpeg") return jpeg;
  throw new Error("Your browser couldn't crop this photo.");
};
