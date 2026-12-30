// Shared helpers: tabs, dropzones, server calls and downloads.
"use strict";

const $ = (id) => document.getElementById(id);
const MAX_BYTES = Number(document.body.dataset.maxBytes);
const MAX_FILES = Number(document.body.dataset.maxFiles);
const TOKEN = document.body.dataset.token; // proves requests come from this page

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text; // textContent keeps filenames harmless
  return node;
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// Sends a form to the local server and turns failures into readable messages.
async function send(path, form, signal) {
  let response;
  try {
    response = await fetch(path, {
      method: "POST",
      body: form,
      headers: { "X-KemptLeaf-Token": TOKEN },
      signal,
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error("Can't reach KemptLeaf. Check that it's still running, then try again.");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || "Something went wrong. Try again.");
  }
  return response;
}

// The base name of a file, without characters that are unsafe in filenames.
function safeStem(filename) {
  const stem = filename.replace(/\.[^.]*$/, "").replace(/[\\/:*?"'`<>|\p{C}]/gu, "");
  return stem.replace(/^[ .]+|[ .]+$/g, "").slice(0, 80) || "pages";
}

function download(blob, filename) {
  const link = element("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

function setUpDropzone(zone, input, onFiles) {
  input.addEventListener("change", () => {
    onFiles([...input.files]);
    input.value = ""; // lets the same file be chosen again
  });
  zone.addEventListener("dragover", (event) => {
    event.preventDefault();
    zone.classList.add("over");
  });
  zone.addEventListener("dragleave", () => zone.classList.remove("over"));
  zone.addEventListener("drop", (event) => {
    event.preventDefault();
    zone.classList.remove("over");
    onFiles([...event.dataTransfer.files]);
  });
}

// Splits new files into ones to use and messages about ones to skip.
function checkFiles(files, alreadyAdded) {
  const problems = [];
  const accepted = files.filter((file) => {
    if (file.size <= MAX_BYTES) return true;
    problems.push(`${file.name} is over the ${formatSize(MAX_BYTES)} limit.`);
    return false;
  });
  const room = MAX_FILES - alreadyAdded;
  if (accepted.length > room) {
    problems.push(`Only ${MAX_FILES} photos fit at a time, so some were skipped.`);
    accepted.length = Math.max(room, 0);
  }
  return { accepted, problems };
}

// A photo dropped outside a dropzone would otherwise replace the page.
for (const type of ["dragover", "drop"]) {
  window.addEventListener(type, (event) => event.preventDefault());
}

const tabs = [...document.querySelectorAll('[role="tab"]')];

function selectTab(chosen) {
  for (const tab of tabs) {
    const active = tab === chosen;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    $(tab.getAttribute("aria-controls")).hidden = !active;
  }
}

tabs.forEach((tab, index) => {
  tab.addEventListener("click", () => selectTab(tab));
  tab.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const next = tabs[(index + 1) % tabs.length]; // two tabs, so both keys switch
    selectTab(next);
    next.focus();
  });
});
