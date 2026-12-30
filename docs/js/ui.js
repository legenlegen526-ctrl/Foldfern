// Shared screen helpers: elements, tabs, choosing files, saving results.

import { MAX_FILES, makeZip } from "./files.js";
import { PhotoProblem } from "./photos.js";

export const $ = (id) => document.getElementById(id);

export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text; // textContent keeps filenames harmless
  return node;
}

export function button(text, label, action, className = "") {
  const node = element("button", className, text);
  node.type = "button";
  node.setAttribute("aria-label", label);
  node.addEventListener("click", action);
  return node;
}

export function explain(error) {
  if (error instanceof PhotoProblem) return error.message;
  return "Something went wrong with that photo. Close other apps and try again.";
}

/** Let the screen update before the next piece of heavy work. */
export const pause = () => new Promise((resolve) => setTimeout(resolve, 20));

export function onFilesChosen(input, alreadyAdded, use) {
  input.addEventListener("change", () => {
    const files = [...input.files];
    input.value = ""; // lets the same photo be chosen again
    const room = Math.max(MAX_FILES - alreadyAdded(), 0);
    use(files.slice(0, room), files.length > room ? `Only ${MAX_FILES} photos fit at a time, so some were skipped.` : "");
  });
}

export function setUpTabs() {
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  const select = (chosen) => {
    for (const tab of tabs) {
      const active = tab === chosen;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      $(tab.getAttribute("aria-controls")).hidden = !active;
    }
  };
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => select(tab));
    tab.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      const next = tabs[(index + 1) % tabs.length];
      select(next);
      next.focus();
    });
  });
}

const canShare = (files) => Boolean(navigator.canShare?.({ files }));

/**
 * Save results, given as [{ name, type, bytes }]. Phones offer their share
 * sheet, which includes "Save Image". Other browsers get a normal download.
 */
export async function save(results, zipName) {
  const files = results.map(({ name, type, bytes }) => new File([bytes], name, { type }));
  if (files.length <= 10 && canShare(files)) {
    try {
      await navigator.share({ files });
      return;
    } catch (error) {
      if (error.name === "AbortError") return; // They closed the share sheet.
    }
  }
  if (files.length === 1) download(files[0]);
  else download(new File([makeZip(results)], zipName, { type: "application/zip" }));
}

function download(file) {
  const link = element("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
