// Scan to Clean PDF: tidy photos of pages and join them into one document.

import { cleanPage } from "./cleanup.js";
import { formatSize, safeStem } from "./files.js";
import { PAGE_LONG_SIDE, blackAndWhitePicture, jpgPicture, makePdf } from "./pdf.js";
import { encode, openPhoto, release, resize } from "./photos.js";
import { $, button, element, explain, onFilesChosen, pause, save } from "./ui.js";

const PREVIEW_LONG_SIDE = 1000;
const SLIDERS = ["brightness", "contrast", "threshold"];
const defaults = () => ({ mode: "gray", brightness: 0, contrast: 0, threshold: 0 });

function toLongSide(photo, side) {
  const scale = side / Math.max(photo.width, photo.height);
  return resize(photo, Math.max(1, photo.width * scale), Math.max(1, photo.height * scale), "#fff");
}

function clean(canvas, settings) {
  const { width, height } = canvas;
  const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
  return cleanPage(data, width, height, settings);
}

function paint(canvas, width, height, { rgb, gray }) {
  const pixels = new ImageData(width, height);
  if (rgb) pixels.data.set(rgb);
  else {
    for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
      pixels.data[p] = pixels.data[p + 1] = pixels.data[p + 2] = gray[i];
      pixels.data[p + 3] = 255;
    }
  }
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d").putImageData(pixels, 0, 0);
}

async function finishPage({ file, settings }) {
  const photo = await openPhoto(file);
  const page = toLongSide(photo, PAGE_LONG_SIDE);
  release(photo);
  try {
    const { width, height } = page;
    const result = clean(page, settings);
    if (settings.mode === "bw") return await blackAndWhitePicture(result.gray, width, height);
    paint(page, width, height, result);
    return jpgPicture(await encode(page, "jpg", 82), width, height);
  } finally {
    release(page);
  }
}

export function setUpScan() {
  const form = $("scan-form");
  const status = $("scan-status");
  const list = $("scan-pages");
  let pages = []; // { file, small, settings }
  let selected = null;
  let document = null; // the finished PDF
  let busy = false;
  let redraw = 0;

  function setBusy(value) {
    busy = value;
    $("scan-input").disabled = busy;
    refresh();
  }

  function refresh() {
    $("scan-work").hidden = pages.length === 0;
    $("scan-make").disabled = busy;
    $("scan-make").textContent = pages.length > 1 ? `Make PDF with ${pages.length} pages` : "Make PDF";
    $("scan-result").hidden = !document;
    list.replaceChildren(...pages.map(row));
    if (selected) $("scan-caption").textContent = `Page ${pages.indexOf(selected) + 1} of ${pages.length}`;
  }

  /** The finished PDF no longer matches once anything about the pages changes. */
  function changed() {
    document = null;
    $("scan-result").hidden = true;
  }

  function row(page, index) {
    const item = element("li", page === selected ? "page selected" : "page");
    const pick = button(`${index + 1}. ${page.file.name}`, `Show page ${index + 1}, ${page.file.name}`, () => select(page), "pick");
    pick.setAttribute("aria-pressed", String(page === selected));
    const tools = element("div", "page-tools");
    const tool = (text, label, disabled, action) => {
      const node = button(text, label, action, "quiet");
      node.disabled = disabled || busy;
      tools.append(node);
    };
    tool("Up", `Move page ${index + 1} up`, index === 0, () => move(index, -1));
    tool("Down", `Move page ${index + 1} down`, index === pages.length - 1, () => move(index, 1));
    tool("Remove", `Remove page ${index + 1}`, false, () => remove(index));
    item.append(pick, tools);
    return item;
  }

  function move(index, step) {
    const [page] = pages.splice(index, 1);
    pages.splice(index + step, 0, page);
    changed();
    refresh();
    list.children[index + step].querySelector(".pick").focus();
  }

  function remove(index) {
    const [page] = pages.splice(index, 1);
    release(page.small);
    changed();
    if (page === selected) {
      selected = null;
      if (pages.length) select(pages[Math.min(index, pages.length - 1)]);
    }
    refresh();
  }

  function select(page) {
    selected = page;
    showSettings();
    refresh();
    preview();
  }

  function showSettings() {
    const { settings } = selected;
    form.elements.mode.value = settings.mode;
    for (const name of SLIDERS) {
      form.elements[name].value = settings[name];
      form.elements[name].closest("label").querySelector("output").textContent = settings[name];
    }
    $("threshold-field").hidden = settings.mode !== "bw";
  }

  /** Redraw at most once per frame while a slider moves. */
  function preview() {
    cancelAnimationFrame(redraw);
    redraw = requestAnimationFrame(() => {
      if (!selected) return;
      const { small, settings } = selected;
      paint($("scan-preview"), small.width, small.height, clean(small, settings));
    });
  }

  onFilesChosen($("scan-input"), () => pages.length, async (files, problem) => {
    const problems = problem ? [problem] : [];
    setBusy(true);
    for (const [index, file] of files.entries()) {
      status.textContent = `Opening photo ${index + 1} of ${files.length}…`;
      await pause();
      try {
        const photo = await openPhoto(file);
        const small = toLongSide(photo, PREVIEW_LONG_SIDE);
        release(photo);
        const settings = pages.length ? { ...pages.at(-1).settings } : defaults();
        pages.push({ file, small, settings });
        changed();
        if (!selected) select(pages[0]);
      } catch (error) {
        problems.push(`${file.name}: ${explain(error)}`);
      }
    }
    status.textContent = problems.join(" ");
    setBusy(false);
  });

  form.addEventListener("submit", (event) => event.preventDefault());

  form.addEventListener("input", () => {
    if (!selected) return;
    selected.settings.mode = form.elements.mode.value;
    for (const name of SLIDERS) selected.settings[name] = Number(form.elements[name].value);
    changed();
    showSettings();
    preview();
  });

  $("scan-reset").addEventListener("click", () => {
    selected.settings = { ...defaults(), mode: selected.settings.mode };
    changed();
    showSettings();
    preview();
  });

  $("scan-all").addEventListener("click", () => {
    for (const page of pages) page.settings = { ...selected.settings };
    changed();
    status.textContent = "These cleanup settings now apply to every page.";
  });

  $("scan-make").addEventListener("click", async () => {
    // Copies, so moving a slider meanwhile can't change a half-made document.
    const work = pages.map((page) => ({ file: page.file, settings: { ...page.settings } }));
    changed();
    setBusy(true);
    form.inert = true;
    try {
      const pictures = [];
      for (const [index, page] of work.entries()) {
        status.textContent = `Cleaning page ${index + 1} of ${work.length}…`;
        await pause();
        pictures.push(await finishPage(page));
      }
      const name = `${safeStem(work[0].file.name)}_clean_scan.pdf`;
      document = { name, type: "application/pdf", bytes: makePdf(pictures) };
      $("scan-name").textContent = name;
      $("scan-size").textContent = `${work.length} ${work.length === 1 ? "page" : "pages"}, ${formatSize(document.bytes.length)}`;
      status.textContent = "Your PDF is ready at the bottom of the page.";
    } catch (error) {
      status.textContent = explain(error);
    } finally {
      form.inert = false;
      setBusy(false);
    }
    if (document) $("scan-result").scrollIntoView({ block: "center" });
  });

  $("scan-save").addEventListener("click", () => save([document]));
}
