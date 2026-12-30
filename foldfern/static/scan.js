// Tab 2: Scan to Clean PDF.
"use strict";

(() => {
  const form = $("scan-form");
  const status = $("scan-status");
  const list = $("scan-pages");
  const preview = $("scan-preview");
  const exportButton = $("scan-export");
  const SLIDERS = ["brightness", "contrast", "threshold"];

  let pages = []; // { file, source, thumb, settings }
  let selected = null;
  let previewTimer = null;
  let previewRequest = null;
  let loading = 0; // photos still being read
  let exporting = false;

  const defaults = () => ({ mode: "gray", brightness: 0, contrast: 0, threshold: 0 });

  async function addFiles(files) {
    const { accepted, problems } = checkFiles(files, pages.length + loading);
    loading += accepted.length;
    refreshExport();
    for (const file of accepted) {
      status.textContent = `Opening ${file.name}…`;
      const body = new FormData();
      body.append("file", file);
      try {
        // The server sends back a small upright copy, so previews stay quick.
        const source = await (await send("/api/scan/page", body)).blob();
        const settings = pages.length ? { ...pages.at(-1).settings } : defaults();
        const page = { file, source, thumb: URL.createObjectURL(source), settings };
        pages.push(page);
        if (!selected) select(page);
        render();
      } catch (error) {
        problems.push(`${file.name}: ${error.message}`);
      }
      loading -= 1;
    }
    status.textContent = problems.join(" ");
    refreshExport();
  }

  function refreshExport() {
    exportButton.disabled = exporting || loading > 0 || pages.length === 0;
    exportButton.textContent = exporting ? "Saving PDF…"
      : pages.length > 1 ? `Save ${pages.length} pages as PDF` : "Save as PDF";
  }

  function smallButton(text, label, disabled, action) {
    const button = element("button", "quiet", text);
    button.type = "button";
    button.disabled = disabled;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", action);
    return button;
  }

  function render() {
    $("scan-work").hidden = pages.length === 0;
    list.replaceChildren(...pages.map((page, index) => {
      const row = element("li", page === selected ? "page selected" : "page");
      const pick = element("button", "pick");
      pick.type = "button";
      pick.setAttribute("aria-pressed", String(page === selected));
      const thumb = element("img");
      thumb.src = page.thumb;
      thumb.alt = "";
      pick.append(thumb, element("span", "name", `${index + 1}. ${page.file.name}`));
      pick.addEventListener("click", () => select(page));

      const tools = element("div", "page-tools");
      tools.append(
        smallButton("Up", `Move page ${index + 1} up`, index === 0, () => move(index, -1)),
        smallButton("Down", `Move page ${index + 1} down`, index === pages.length - 1, () => move(index, 1)),
        smallButton("Remove", `Remove page ${index + 1}`, false, () => remove(index)),
      );
      row.append(pick, tools);
      return row;
    }));
    updateCaption();
    refreshExport();
  }

  function updateCaption() {
    if (selected) {
      $("scan-caption").textContent = `Page ${pages.indexOf(selected) + 1} of ${pages.length}`;
    }
  }

  function move(index, step) {
    const [page] = pages.splice(index, 1);
    pages.splice(index + step, 0, page);
    render();
    // Redrawing the list drops keyboard focus, so put it back on the moved page.
    list.children[index + step].querySelector(".pick").focus();
  }

  function remove(index) {
    const [page] = pages.splice(index, 1);
    URL.revokeObjectURL(page.thumb);
    if (page === selected) {
      selected = null;
      const next = pages[Math.min(index, pages.length - 1)];
      if (next) select(next);
      else stopPreview();
    }
    render();
  }

  function select(page) {
    selected = page;
    showSettings();
    render();
    requestPreview(0);
  }

  function showSettings() {
    const { settings } = selected;
    form.elements.mode.value = settings.mode;
    for (const name of SLIDERS) {
      const slider = form.elements[name];
      slider.value = settings[name];
      slider.closest("label").querySelector("output").textContent = settings[name];
    }
    $("threshold-field").hidden = settings.mode !== "bw";
  }

  function stopPreview() {
    clearTimeout(previewTimer);
    previewRequest?.abort();
  }

  function requestPreview(delay = 150) {
    stopPreview();
    previewTimer = setTimeout(loadPreview, delay);
  }

  async function loadPreview() {
    const request = new AbortController();
    previewRequest = request;
    const body = new FormData();
    for (const [key, value] of Object.entries(selected.settings)) body.append(key, value);
    body.append("file", selected.source, "page.jpg");
    try {
      const blob = await (await send("/api/scan/preview", body, request.signal)).blob();
      if (request.signal.aborted) return;
      URL.revokeObjectURL(preview.src);
      preview.src = URL.createObjectURL(blob);
    } catch (error) {
      if (error.name !== "AbortError") status.textContent = error.message;
    }
  }

  form.addEventListener("submit", (event) => event.preventDefault());

  form.addEventListener("input", () => {
    if (!selected) return;
    selected.settings.mode = form.elements.mode.value;
    for (const name of SLIDERS) selected.settings[name] = Number(form.elements[name].value);
    showSettings();
    requestPreview();
  });

  $("scan-reset").addEventListener("click", () => {
    selected.settings = { ...defaults(), mode: selected.settings.mode };
    showSettings();
    requestPreview(0);
  });

  $("scan-all").addEventListener("click", () => {
    for (const page of pages) page.settings = { ...selected.settings };
    status.textContent = "These cleanup settings now apply to every page.";
  });

  exportButton.addEventListener("click", async () => {
    const body = new FormData();
    for (const page of pages) body.append("files", page.file);
    body.append("settings", JSON.stringify(pages.map((page) => page.settings)));
    const stem = safeStem(pages[0].file.name);
    exporting = true;
    refreshExport();
    status.textContent = "";
    try {
      const response = await send("/api/scan/export", body);
      download(await response.blob(), `${stem}_clean_scan.pdf`);
      status.textContent = `Saved ${stem}_clean_scan.pdf to your downloads.`;
    } catch (error) {
      status.textContent = error.message;
    } finally {
      exporting = false;
      refreshExport();
    }
  });

  setUpDropzone($("scan-drop"), $("scan-input"), addFiles);
})();
