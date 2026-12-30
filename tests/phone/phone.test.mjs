// Tests for the phone version. Run with: node --test tests/phone/phone.test.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

import { cleanPage } from "../../docs/js/cleanup.js";
import { join, makeZip, photoKind, safeStem, stripMetadata } from "../../docs/js/files.js";
import { blackAndWhitePicture, jpgPicture, makePdf } from "../../docs/js/pdf.js";

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const bytes = (value) => Uint8Array.from(value, (c) => (typeof c === "string" ? c.charCodeAt(0) : c));
const latin = (data) => Buffer.from(data).toString("latin1");

/** Paper that is bright on the left and in shadow on the right, with ink on each side. */
function shadowyPage(width = 800, height = 600) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const paper = x < width / 2 ? 235 - x / 8 : 110;
      const ink = y > 200 && y < 400 && (Math.abs(x - 150) < 4 || Math.abs(x - 650) < 4);
      rgba.set([ink ? paper / 4 : paper, ink ? paper / 4 : paper, ink ? paper / 4 : paper, 255], (y * width + x) * 4);
    }
  }
  return rgba;
}

const settings = (mode, more) => ({ mode, brightness: 0, contrast: 0, threshold: 0, ...more });
const average = (values) => values.reduce((a, b) => a + b, 0) / values.length;

test("grayscale and black-and-white remove shadows and keep the writing", () => {
  for (const mode of ["gray", "bw"]) {
    const { gray } = cleanPage(shadowyPage(), 800, 600, settings(mode));
    const at = (x) => gray[300 * 800 + x];
    for (const x of [50, 300, 500, 750]) assert.ok(at(x) > 235, `${mode} paper at ${x}: ${at(x)}`);
    for (const x of [150, 650]) assert.ok(at(x) < 90, `${mode} ink at ${x}: ${at(x)}`);
    if (mode === "bw") {
      assert.deepEqual([...new Set(gray)].sort(), [0, 255]);
      const ink = gray.filter((v) => v === 0).length / gray.length;
      assert.ok(ink < 0.02, `ink used: ${ink}`); // The shadow's edge leaves almost none.
    }
  }
});

test("original mode only changes when a slider moves", () => {
  const page = shadowyPage(40, 30);
  assert.deepEqual(cleanPage(page, 40, 30, settings("original")).rgb, page);
  const brighter = cleanPage(page, 40, 30, settings("original", { brightness: 50 })).rgb;
  assert.ok(average(brighter) > average(page));
});

test("the ink slider makes black-and-white pages darker", () => {
  const ink = (threshold) => average(cleanPage(shadowyPage(), 800, 600, settings("bw", { threshold })).gray);
  assert.ok(ink(90) < ink(-90));
});

test("tiny and very thin pages don't break cleanup", () => {
  for (const [w, h] of [[1, 1], [2750, 1], [1, 2750]]) {
    assert.equal(cleanPage(new Uint8ClampedArray(w * h * 4), w, h, settings("bw")).gray.length, w * h);
  }
});

test("photos are recognized by their contents", () => {
  assert.equal(photoKind(bytes([0xff, 0xd8, 0xff, 0xe0])), "jpg");
  assert.equal(photoKind(bytes([0, 0, 0, 24, ..."ftypheic"])), "heic");
  assert.equal(photoKind(bytes("RIFF0000WEBP")), "webp");
  for (const fake of ["", "<svg onload=alert(1)>", "<html>", "%PDF-1.4", "GIF89a"]) assert.equal(photoKind(bytes(fake)), null);
});

test("hidden data is removed from every format", () => {
  const segment = (marker, value) => [0xff, marker, 0, value.length + 2, ...value];
  const jpg = stripMetadata(bytes([
    0xff, 0xd8, ...segment(0xe0, "JFIF"), ...segment(0xe1, "Exif SECRET"), ...segment(0xed, "SECRET"),
    ...segment(0xfe, "SECRET"), ...segment(0xdb, "table"), 0xff, 0xda, ..."pixels",
  ]));
  assert.match(latin(jpg), /JFIF.*table.*pixels/s);

  const chunk = (name, value) => [0, 0, 0, value.length, ...name, ...value, 0, 0, 0, 0];
  const png = stripMetadata(bytes([
    0x89, ..."PNG\r\n\x1a\n", ...chunk("IHDR", "head"), ...chunk("tEXt", "SECRET"), ...chunk("eXIf", "SECRET"),
    ...chunk("iTXt", "SECRET"), ...chunk("IDAT", "pixels"), ...chunk("IEND", ""),
  ]));
  assert.match(latin(png), /IHDR.*IDAT.*pixels.*IEND/s);

  const part = (name, value) => [...name, value.length, 0, 0, 0, ...value, ...(value.length % 2 ? [0] : [])];
  const webp = stripMetadata(bytes([
    ..."RIFF\0\0\0\0WEBP", ...part("VP8X", [0x2c, 0, 0, 0, 0, 0, 0, 0, 0, 0]), ...part("VP8 ", "pixels"),
    ...part("EXIF", "SECRET!"), ...part("XMP ", "SECRET"),
  ]));
  assert.equal(webp[20], 0);
  assert.equal(new DataView(webp.buffer).getUint32(4, true), webp.length - 8);

  for (const result of [jpg, png, webp]) assert.doesNotMatch(latin(result), /SECRET|Exif|EXIF|XMP/);
});

test("filenames are made safe", () => {
  assert.equal(safeStem("../../evil.exe"), "evil");
  assert.equal(safeStem("C:\\Users\\me\\cat.jpg"), "cat");
  assert.equal(safeStem("<script>alert(1)</script>.jpg"), "script");
  assert.equal(safeStem("....") + safeStem("") + safeStem(null), "photophotophoto");
  assert.ok(safeStem("x".repeat(500)).length <= 80);
});

test("PDFs have the right pages and no hidden details", async () => {
  const pdf = latin(makePdf([
    await blackAndWhitePicture(new Uint8Array(20 * 10).fill(255), 20, 10),
    jpgPicture(bytes("fake jpg"), 2063, 2750),
  ]));
  assert.match(pdf, /^%PDF-1\.4/);
  assert.match(pdf, /\/Count 2/);
  assert.match(pdf, /MediaBox\[0 0 594\.14 792\.00\]/);
  assert.doesNotMatch(pdf, /Author|Creator|Producer|Title|Date|Info/);
  for (const [, offset, number] of [...pdf.matchAll(/(\d{10}) 00000 n/g)].map((m, i) => [m[0], Number(m[1]), i + 1])) {
    assert.ok(pdf.startsWith(`${number} 0 obj`, offset));
  }
});

test("zip files list each photo once, even with matching names", () => {
  const zip = latin(makeZip([
    { name: "a.jpg", bytes: bytes("one") }, { name: "A.jpg", bytes: bytes("two") },
  ]));
  assert.equal(zip.split("A_2.jpg").length - 1, 2);
  assert.equal(join([bytes("a"), bytes("b")]).length, 2);
});

test("the page can't contact anything and works offline", () => {
  const html = read("docs/index.html");
  assert.match(html, /connect-src 'none'/);
  assert.doesNotMatch(html, /unsafe|\son\w+=|\sstyle=|<style/);
  const files = readdirSync(new URL("docs/", root), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath.replaceAll("\\", "/").split("/docs")[1]}/${entry.name}`.replace(/^\/+/, ""));
  const worker = read("docs/sw.js");
  for (const file of files) {
    if (!["sw.js", ".nojekyll"].includes(file)) assert.ok(worker.includes(`"${file}"`), `${file} isn't saved for offline use`);
    if (/\.(js|css|html)$/.test(file)) {
      const code = read(`docs/${file}`);
      assert.doesNotMatch(code, /https?:\/\/|innerHTML|\beval\(|sendBeacon|XMLHttpRequest|WebSocket/, file);
      if (file !== "sw.js") assert.doesNotMatch(code, /\bfetch\(/, file);
    }
  }
});

test("artwork matches the computer version", () => {
  assert.equal(read("docs/icons/leaf.svg"), read("kemptleaf/static/leaf.svg"));
  assert.equal(read("docs/js/theme.js"), read("kemptleaf/static/theme.js"));
});
