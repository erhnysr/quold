import { getLang, setLang } from "./core.js";
export function langSwitch(el) {
  const draw = () => { el.innerHTML = ["tr", "en"].map((l) => `<button type="button" data-l="${l}" aria-pressed="${l === getLang()}">${l.toUpperCase()}</button>`).join(""); };
  el.className = "lang"; el.setAttribute("role", "group"); el.setAttribute("aria-label", "Language");
  el.addEventListener("click", (e) => { const l = e.target.dataset.l; if (l) { setLang(l); draw(); } });
  draw();
}
