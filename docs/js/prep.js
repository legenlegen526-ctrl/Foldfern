// Ready to Upload: convert, shrink and strip photos.

import { formatSize, safeStem } from "./files.js";
import { GOALS, TYPES, canSaveWebp, compress, openPhoto, release } from "./photos.js";
import { $, button, element, explain, onFilesChosen, pause, save } from "./ui.js";

export function setUpPrep() {
  const form = $("prep-form");
  const status = $("prep-status");
  const list = $("prep-results");
  let items = []; // { file, card, result }
  let working = false;

  const finished = () => items.filter((item) => item.result);

  function refresh() {
    $("prep-go").disabled = working || items.length === 0;
    $("prep-go").textContent = items.length > 1 ? `Clean up ${items.length} photos` : "Clean up photo";
    $("prep-all").hidden = working || finished().length < 2;
    $("prep-clear").hidden = working || items.length === 0;
    $("prep-input").disabled = working;
  }

  function show(item, className, name, ...lines) {
    const text = element("div", "card-text");
    text.append(element("b", "name", name), ...lines);
    item.card.className = `card ${className}`;
    item.card.replaceChildren(text);
  }

  function showResult(item) {
    const { result, file, card } = item;
    show(
      item, "done", result.name,
      element("span", "sizes", `${formatSize(file.size)} to ${formatSize(result.bytes.length)}`),
      element("span", "", `${result.width} × ${result.height} px`),
      element("span", "badge", "Metadata stripped"),
      ...(result.goalMet ? [] : [element("span", "", "Still over the size goal. JPG usually gets smaller.")]),
    );
    const thumb = element("img");
    thumb.alt = "";
    thumb.src = URL.createObjectURL(new Blob([result.bytes], { type: result.type }));
    thumb.onload = thumb.onerror = () => URL.revokeObjectURL(thumb.src);
    card.prepend(thumb);
    card.append(button("Save or share", `Save or share ${result.name}`, () => save([result])));
  }

  onFilesChosen($("prep-input"), () => items.length, (files, problem) => {
    for (const file of files) {
      const item = { file, card: element("li"), result: null };
      items.push(item);
      list.append(item.card);
      show(item, "", file.name, element("span", "", `${formatSize(file.size)}. Ready to clean up`));
    }
    status.textContent = problem;
    refresh();
  });

  function chosenGoal() {
    const { goal, quality, maxWidth, maxHeight } = form.elements;
    if (goal.value !== "custom") return GOALS[goal.value];
    const limit = (field) => Math.max(Number.parseInt(field.value, 10) || Infinity, 1);
    return { quality: Number(quality.value), maxWidth: limit(maxWidth), maxHeight: limit(maxHeight) };
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (working || items.length === 0) return;
    const goal = chosenGoal();
    const format = form.elements.format.value;
    working = true;
    refresh();
    // One at a time, because phones have little memory to spare.
    for (const [index, item] of items.entries()) {
      status.textContent = `Cleaning photo ${index + 1} of ${items.length}…`;
      item.result = null;
      await pause();
      let photo;
      try {
        photo = await openPhoto(item.file);
        const made = await compress(photo, format, goal);
        item.result = { ...made, name: `${safeStem(item.file.name)}_ready.${format}`, type: TYPES[format] };
        showResult(item);
      } catch (error) {
        show(item, "failed", item.file.name, element("span", "", explain(error)));
      } finally {
        if (photo) release(photo);
      }
    }
    working = false;
    const done = finished().length;
    status.textContent = done === items.length
      ? "All done. Your originals are unchanged."
      : `${done} of ${items.length} photos cleaned. See the list for the ones that failed.`;
    refresh();
  });

  form.addEventListener("input", () => {
    $("custom-options").hidden = form.elements.goal.value !== "custom";
    $("quality-field").hidden = form.elements.format.value === "png"; // PNG is lossless
    $("quality-field").querySelector("output").textContent = form.elements.quality.value;
  });

  $("prep-all").addEventListener("click", () => save(finished().map((item) => item.result), "kemptleaf_ready.zip"));

  $("prep-clear").addEventListener("click", () => {
    items = [];
    list.replaceChildren();
    status.textContent = "";
    refresh();
  });

  canSaveWebp().then((supported) => {
    if (!supported) $("webp-option").remove();
  });
}
