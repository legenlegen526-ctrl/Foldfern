// Tab 1: Ready to Upload.
"use strict";

(() => {
  const form = $("prep-form");
  const status = $("prep-status");
  const results = $("prep-results");
  const goButton = $("prep-go");
  const zipButton = $("prep-zip");
  const clearButton = $("prep-clear");

  let items = []; // { file, card, output, filename }
  let working = false;

  function refresh() {
    const done = items.filter((item) => item.output);
    goButton.disabled = working || items.length === 0;
    goButton.textContent = items.length > 1 ? `Clean up ${items.length} photos` : "Clean up photo";
    zipButton.hidden = working || done.length < 2;
    clearButton.hidden = working || items.length === 0;
  }

  function addFiles(files) {
    if (working) {
      status.textContent = "Wait for the current photos to finish, then add more.";
      return;
    }
    const { accepted, problems } = checkFiles(files, items.length);
    for (const file of accepted) {
      const card = element("li", "card");
      results.append(card);
      const item = { file, card, output: null };
      items.push(item);
      showWaiting(item);
    }
    status.textContent = problems.join(" ");
    refresh();
  }

  function showWaiting({ card, file }, note = "Ready to clean up") {
    const text = element("div", "card-text");
    text.append(element("b", "name", file.name), element("span", "", `${formatSize(file.size)}. ${note}`));
    card.className = "card";
    card.replaceChildren(text);
  }

  function showError({ card, file }, message) {
    const text = element("div", "card-text");
    text.append(element("b", "name", file.name), element("span", "", message));
    card.className = "card failed";
    card.replaceChildren(text);
  }

  function showResult(item, details) {
    const { card, file, output } = item;
    const thumb = element("img");
    thumb.alt = "";
    thumb.src = URL.createObjectURL(output);
    thumb.onload = thumb.onerror = () => URL.revokeObjectURL(thumb.src);

    const text = element("div", "card-text");
    text.append(
      element("b", "name", details.filename),
      element("span", "sizes", `${formatSize(file.size)} to ${formatSize(output.size)}`),
      element("span", "", `${details.width} × ${details.height} px`),
    );
    if (details.stripped) {
      const found = [details.hadGps && "GPS location", details.hadCamera && "camera info"].filter(Boolean);
      text.append(element("span", "badge",
        found.length ? `Metadata stripped, including ${found.join(" and ")}` : "Metadata stripped"));
    } else {
      text.append(element("span", "badge warn",
        details.hadGps ? "Metadata kept, including GPS location" : "Metadata kept"));
    }
    if (!details.goalMet) {
      text.append(element("span", "", "Still over the size goal. JPG usually gets smaller."));
    }

    const button = element("button", "", "Download");
    button.type = "button";
    button.setAttribute("aria-label", `Download ${details.filename}`);
    button.addEventListener("click", () => download(output, details.filename));

    card.className = "card done";
    card.replaceChildren(thumb, text, button);
  }

  async function process(item, settings) {
    const body = new FormData();
    for (const [key, value] of settings) body.append(key, value);
    body.append("file", item.file);
    item.output = null;
    showWaiting(item, "Working on it…");
    try {
      const response = await send("/api/prep", body);
      const details = JSON.parse(response.headers.get("X-KemptLeaf-Result"));
      item.output = await response.blob();
      item.filename = details.filename;
      showResult(item, details);
    } catch (error) {
      showError(item, error.message);
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (working || items.length === 0) return;
    const settings = new FormData(form);
    settings.set("strip", String(form.elements.strip.checked));
    working = true;
    refresh();
    // One at a time keeps memory use low and shows progress card by card.
    for (const [index, item] of items.entries()) {
      status.textContent = `Cleaning photo ${index + 1} of ${items.length}…`;
      await process(item, settings);
    }
    working = false;
    const done = items.filter((item) => item.output).length;
    status.textContent = done === items.length
      ? "All done. Your originals are unchanged."
      : `${done} of ${items.length} photos cleaned. See the list for the ones that failed.`;
    refresh();
  });

  form.addEventListener("change", () => {
    const custom = form.elements.goal.value === "custom";
    $("custom-options").hidden = !custom;
    $("quality-field").hidden = form.elements.format.value === "png"; // PNG is lossless
  });

  form.elements.quality.addEventListener("input", (event) => {
    $("quality-value").textContent = event.target.value;
  });

  zipButton.addEventListener("click", async () => {
    const body = new FormData();
    for (const item of items) {
      if (item.output) body.append("files", item.output, item.filename);
    }
    zipButton.disabled = true;
    try {
      const response = await send("/api/zip", body);
      download(await response.blob(), "kemptleaf_ready.zip");
    } catch (error) {
      status.textContent = error.message;
    } finally {
      zipButton.disabled = false;
    }
  });

  clearButton.addEventListener("click", () => {
    items = [];
    results.replaceChildren();
    status.textContent = "";
    refresh();
  });

  setUpDropzone($("prep-drop"), $("prep-input"), addFiles);
})();
