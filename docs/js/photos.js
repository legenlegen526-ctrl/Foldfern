// Opening and saving photos with the phone's own image support.

import { MAX_FILE_BYTES, photoKind, stripMetadata } from "./files.js";

const MAX_PIXELS = 60_000_000;
// Phones refuse to draw anything larger, so bigger photos are reduced to this.
const MAX_CANVAS_PIXELS = 16_000_000;
const LOWEST_QUALITY = 45;
const SMALLEST_SIDE = 320;
const MB = 1024 * 1024;

export const TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

export const GOALS = {
  email: { quality: 85, maxWidth: 4096, maxHeight: 4096, target: 20 * MB },
  portal: { quality: 82, maxWidth: 2400, maxHeight: 2400, target: 2 * MB },
  web: { quality: 75, maxWidth: 1280, maxHeight: 1280, target: 300 * 1024 },
};

/** A problem that is safe and useful to show. */
export class PhotoProblem extends Error {}

/** Open a photo as an upright canvas. The browser applies the saved rotation. */
export async function openPhoto(file) {
  if (file.size > MAX_FILE_BYTES) throw new PhotoProblem("This file is over the 50 MB limit.");
  const kind = photoKind(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
  if (!kind) throw new PhotoProblem("This isn't a JPG, PNG, WebP or HEIC photo.");

  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
      image.src = url;
    }).catch(() => {
      throw new PhotoProblem(kind === "heic"
        ? "This browser can't open HEIC photos. Safari on iPhone can, or save the photo as JPG first."
        : "This photo couldn't be read. It may be damaged.");
    });
    const pixels = image.naturalWidth * image.naturalHeight;
    if (!pixels) throw new PhotoProblem("This photo couldn't be read. It may be damaged.");
    if (pixels > MAX_PIXELS) throw new PhotoProblem("This photo is over the 60 megapixel limit.");
    const scale = Math.min(1, Math.sqrt(MAX_CANVAS_PIXELS / pixels));
    return draw(image, image.naturalWidth * scale, image.naturalHeight * scale);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function draw(source, width, height, background) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(width));
  canvas.height = Math.max(1, Math.floor(height));
  const context = canvas.getContext("2d", { willReadFrequently: Boolean(background) });
  if (!context) throw new PhotoProblem("The phone ran out of memory. Close other tabs and try again.");
  if (background) {
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Phones hold on to canvas memory unless it is given back like this. */
export function release(canvas) {
  canvas.width = canvas.height = 0;
}

/** Resize without changing the original canvas. Halving in steps keeps detail smooth. */
export function resize(canvas, width, height, background) {
  let current = canvas;
  while (current.width > width * 2 && current.height > height * 2) {
    const next = draw(current, current.width / 2, current.height / 2, background);
    if (current !== canvas) release(current);
    current = next;
  }
  const result = draw(current, Math.round(width), Math.round(height), background);
  if (current !== canvas) release(current);
  return result;
}

export async function encode(canvas, format, quality) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, TYPES[format], quality / 100));
  if (!blob) throw new PhotoProblem("The phone ran out of memory. Close other tabs and try again.");
  if (blob.type !== TYPES[format]) throw new PhotoProblem("This browser can't save that format. Choose JPG.");
  return stripMetadata(new Uint8Array(await blob.arrayBuffer()));
}

/** Some browsers, including Safari, can open WebP but not save it. */
export async function canSaveWebp() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, TYPES.webp));
  return blob?.type === TYPES.webp;
}

/** Lower quality first, then dimensions, until the goal's target size is met. */
export async function compress(photo, format, goal) {
  const background = format === "jpg" ? "#fff" : undefined;
  let scale = Math.min(goal.maxWidth / photo.width, goal.maxHeight / photo.height, 1);
  let { quality } = goal;
  let canvas = resize(photo, photo.width * scale, photo.height * scale, background);
  try {
    for (;;) {
      const bytes = await encode(canvas, format, quality);
      const result = { bytes, width: canvas.width, height: canvas.height };
      if (!goal.target || bytes.length <= goal.target) return { ...result, goalMet: true };
      if (format !== "png" && quality > LOWEST_QUALITY) {
        quality = Math.max(LOWEST_QUALITY, quality - 10);
        continue;
      }
      const side = Math.max(canvas.width, canvas.height);
      if (side <= SMALLEST_SIDE) return { ...result, goalMet: false };
      // File size roughly follows the pixel count, so estimate the next step.
      const step = Math.min(0.9, Math.sqrt(goal.target / bytes.length) * 0.97);
      scale *= Math.max(SMALLEST_SIDE / side, step);
      release(canvas);
      canvas = resize(photo, photo.width * scale, photo.height * scale, background);
    }
  } finally {
    release(canvas);
  }
}
