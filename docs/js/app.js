import { setUpPrep } from "./prep.js";
import { setUpScan } from "./scan.js";
import { $, setUpTabs } from "./ui.js";

setUpTabs();
setUpPrep();
setUpScan();

const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
$("install").hidden = Boolean(installed);

// Saves the app itself, never your photos, so it opens without internet.
navigator.serviceWorker?.register("sw.js").catch(() => {});
