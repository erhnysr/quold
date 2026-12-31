// A dark room with the vault's dial in it: words on one side, the dial on the other.
import { dial } from "./dial.js";
export const ground = '<i class="sky"></i><i class="sun"></i><i class="grain"></i>';
export function room(el, more = "") {
  el.innerHTML = `<div class="vault room ${more}">${ground}<div class="l"></div><div class="r"><div class="stage"></div><div class="say"></div></div></div>`;
  const [l, stage, say] = [".l", ".stage", ".say"].map((q) => el.querySelector(q)), way = dial(el.querySelector(".sun"), { quiet: true }); stage.append(way.set); way.here();
  return { l, stage, say, way };
}
