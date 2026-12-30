// A minimal PDF writer: one picture per page and no document details at all.

import { join } from "./files.js";

export const PAGE_DPI = 250;
export const PAGE_LONG_SIDE = 11 * PAGE_DPI; // 11 inches suits both Letter and A4

/** Pack a black-and-white page (one byte per pixel) into a compact PDF picture. */
export async function blackAndWhitePicture(gray, width, height) {
  const rowBytes = Math.ceil(width / 8);
  const bits = new Uint8Array(rowBytes * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (gray[y * width + x]) bits[y * rowBytes + (x >> 3)] |= 128 >> (x & 7);
    }
  }
  const picture = { width, height, color: "/DeviceGray", depth: 1 };
  // Older phones can't compress here. The page still works, just a bit larger.
  if (typeof CompressionStream === "undefined") return { ...picture, data: bits };
  const stream = new Blob([bits]).stream().pipeThrough(new CompressionStream("deflate"));
  const data = new Uint8Array(await new Response(stream).arrayBuffer());
  return { ...picture, data, filter: "/FlateDecode" };
}

export function jpgPicture(data, width, height) {
  return { width, height, color: "/DeviceRGB", depth: 8, data, filter: "/DCTDecode" };
}

export function makePdf(pictures) {
  const encode = (value) => new TextEncoder().encode(value);
  const points = (pixels) => ((pixels * 72) / PAGE_DPI).toFixed(2);
  const pageIds = pictures.map((_, i) => 3 + i * 3);
  const objects = [
    [encode("<</Type/Catalog/Pages 2 0 R>>")],
    [encode(`<</Type/Pages/Count ${pictures.length}/Kids[${pageIds.map((id) => `${id} 0 R`).join(" ")}]>>`)],
  ];
  const stream = (details, data) => [
    encode(`<<${details}/Length ${data.length}>>\nstream\n`), data, encode("\nendstream"),
  ];
  pictures.forEach((picture, i) => {
    const [width, height] = [points(picture.width), points(picture.height)];
    objects.push([encode(
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${width} ${height}]` +
      `/Resources<</XObject<</P ${pageIds[i] + 2} 0 R>>>>/Contents ${pageIds[i] + 1} 0 R>>`,
    )]);
    objects.push(stream("", encode(`q ${width} 0 0 ${height} 0 0 cm /P Do Q`)));
    objects.push(stream(
      `/Type/XObject/Subtype/Image/Width ${picture.width}/Height ${picture.height}` +
      `/ColorSpace${picture.color}/BitsPerComponent ${picture.depth}` +
      (picture.filter ? `/Filter${picture.filter}` : ""),
      picture.data,
    ));
  });

  const parts = [encode("%PDF-1.4\n"), Uint8Array.of(0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a)];
  let at = parts[0].length + parts[1].length;
  const add = (part) => {
    parts.push(part);
    at += part.length;
  };
  const offsets = objects.map((object, i) => {
    const offset = at;
    add(encode(`${i + 1} 0 obj\n`));
    object.forEach(add);
    add(encode("\nendobj\n"));
    return offset;
  });
  const start = at;
  const table = offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  add(encode(
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${table}` +
    `trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF\n`,
  ));
  return join(parts);
}
