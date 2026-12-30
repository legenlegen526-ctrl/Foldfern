// Runs before the page is drawn so the saved theme doesn't flash.
"use strict";

(() => {
  const root = document.documentElement;
  const read = () => { try { return localStorage.getItem("theme"); } catch { return null; } };
  const save = (theme) => { try { localStorage.setItem("theme", theme); } catch { /* storage is off */ } };

  const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = read() || (systemDark ? "dark" : "light");

  document.addEventListener("DOMContentLoaded", () => {
    const button = document.getElementById("theme-toggle");
    const label = () => {
      button.textContent = root.dataset.theme === "dark" ? "Light mode" : "Dark mode";
    };
    label();
    button.addEventListener("click", () => {
      root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
      save(root.dataset.theme);
      label();
    });
  });
})();
