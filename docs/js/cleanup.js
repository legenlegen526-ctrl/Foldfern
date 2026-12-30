// Page cleanup on raw pixels. Mirrors kemptleaf/scan.py in the computer version.

const clamp = (value) => Math.min(Math.max(Math.round(value), 0), 255);
const table = (rule) => Uint8Array.from({ length: 256 }, (_, value) => clamp(rule(value)));

/** Brightness and contrast run from -100 to 100, where 0 changes nothing. */
function adjustment({ brightness, contrast }) {
  const strength = 1 + (contrast / 100) * (contrast > 0 ? 2 : 0.8);
  return (value) => (value - 128) * strength + 128 + brightness * 0.9;
}

/**
 * Clean one page. `rgba` is canvas pixel data.
 * Returns { rgb } for "original", or { gray } with one byte per pixel.
 */
export function cleanPage(rgba, width, height, settings) {
  if (settings.mode === "original") {
    const lookup = table(adjustment(settings));
    const rgb = new Uint8ClampedArray(rgba.length);
    for (let i = 0; i < rgba.length; i += 4) {
      rgb[i] = lookup[rgba[i]];
      rgb[i + 1] = lookup[rgba[i + 1]];
      rgb[i + 2] = lookup[rgba[i + 2]];
      rgb[i + 3] = 255;
    }
    return { rgb };
  }

  const gray = evenLighting(toGray(rgba), width, height);
  // Mostly-white paper: anything near white becomes white, near black, black.
  const levels = table((value) => ((value - 40) * 255) / 185);
  const adjust = table(adjustment(settings));
  for (let i = 0; i < gray.length; i++) gray[i] = adjust[levels[gray[i]]];
  if (settings.mode === "gray") return { gray };

  // A tiny blur removes paper grain that would otherwise print as specks.
  const smooth = blur(gray, width, height, 0.6);
  const cutoff = 160 + settings.threshold * 0.9;
  return { gray: smooth.map((value) => (value > cutoff ? 255 : 0)) };
}

function toGray(rgba) {
  const gray = new Uint8Array(rgba.length / 4);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = (rgba[p] * 19595 + rgba[p + 1] * 38470 + rgba[p + 2] * 7471 + 32768) >> 16;
  }
  return gray;
}

/**
 * Remove shadows by dividing the page by an estimate of its lighting.
 * On a small copy, a "brightest neighbor" filter erases the writing, then a
 * "darkest neighbor" filter moves shadow edges back to where they were.
 */
function evenLighting(gray, width, height) {
  const scale = Math.min(500 / width, 500 / height, 1);
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  let light = shrink(gray, width, height, w, h);
  light = blur(extreme(extreme(light, w, h, Math.max), w, h, Math.min), w, h, 1.5);

  const result = new Uint8Array(gray.length);
  const columns = positions(width, w);
  const rows = positions(height, h);
  for (let y = 0; y < height; y++) {
    const top = rows.from[y] * w;
    const bottom = rows.to[y] * w;
    const down = rows.part[y];
    for (let x = 0; x < width; x++) {
      const left = columns.from[x];
      const right = columns.to[x];
      const across = columns.part[x];
      const upper = light[top + left] * (1 - across) + light[top + right] * across;
      const lower = light[bottom + left] * (1 - across) + light[bottom + right] * across;
      // The floor stops very dark areas, such as a table edge, becoming noise.
      const paper = Math.max(upper * (1 - down) + lower * down, 50);
      const i = y * width + x;
      result[i] = Math.min((gray[i] * 255) / paper, 255);
    }
  }
  return result;
}

/** For smooth enlarging: which two small pixels each large pixel sits between. */
function positions(large, small) {
  const from = new Uint16Array(large);
  const to = new Uint16Array(large);
  const part = new Float32Array(large);
  for (let i = 0; i < large; i++) {
    const at = Math.min(Math.max(((i + 0.5) * small) / large - 0.5, 0), small - 1);
    from[i] = Math.floor(at);
    to[i] = Math.min(from[i] + 1, small - 1);
    part[i] = at - from[i];
  }
  return { from, to, part };
}

function shrink(gray, width, height, w, h) {
  const small = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor((y * height) / h);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * width) / w);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / w));
      let total = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) total += gray[yy * width + xx];
      }
      small[y * w + x] = Math.round(total / ((y1 - y0) * (x1 - x0)));
    }
  }
  return small;
}

/** Replace each pixel with the largest or smallest in a 15 by 15 square. */
function extreme(pixels, width, height, pick) {
  return alongBothAxes(pixels, width, height, (read) => {
    let best = read(0);
    for (let offset = -7; offset <= 7; offset++) best = pick(best, read(offset));
    return best;
  });
}

function blur(pixels, width, height, sigma) {
  const reach = Math.ceil(sigma * 2.5);
  const weights = [];
  for (let i = -reach; i <= reach; i++) weights.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
  const sum = weights.reduce((a, b) => a + b);
  return alongBothAxes(pixels, width, height, (read) => {
    let total = 0;
    for (let i = -reach; i <= reach; i++) total += read(i) * weights[i + reach];
    return total / sum + 0.5;
  });
}

/** Run a filter over every row, then over every column of the result. */
function alongBothAxes(pixels, width, height, filter) {
  let source = pixels;
  let position = 0;
  let size = 0;
  let start = 0;
  let step = 1;
  const read = (offset) => source[start + Math.min(Math.max(position + offset, 0), size - 1) * step];

  const rows = new Uint8Array(pixels.length);
  size = width;
  for (let y = 0; y < height; y++) {
    start = y * width;
    for (position = 0; position < width; position++) rows[start + position] = filter(read);
  }

  source = rows;
  size = height;
  step = width;
  const result = new Uint8Array(pixels.length);
  for (let x = 0; x < width; x++) {
    start = x;
    for (position = 0; position < height; position++) result[x + position * width] = filter(read);
  }
  return result;
}
