import { getLang, setLang, t } from "./core.js";
/** Text that never changes: English in the page, Turkish beside it in data-tr. */
export function pageWords() {
  const texts = [...document.querySelectorAll("[data-tr]")].map((e) => [e, e.textContent, e.dataset.tr]);
  const draw = () => { for (const [e, en, tr] of texts) e.textContent = t(en, tr); };
  addEventListener("lang", draw); draw();
}
export function langSwitch(el) {
  const draw = () => { el.innerHTML = ["tr", "en"].map((l) => `<button type="button" data-l="${l}" aria-pressed="${l === getLang()}">${l.toUpperCase()}</button>`).join(""); };
  el.className = "lang"; el.setAttribute("role", "group"); el.setAttribute("aria-label", "Language");
  el.addEventListener("click", (e) => { const l = e.target.dataset.l; if (l) { setLang(l); draw(); } });
  draw();
}
