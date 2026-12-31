// What can stand on the dial's glass.
const line = (d, w = 3.2) => `<svg viewBox="0 0 48 48" style="stroke-width:${w}">${d}</svg>`;
export const MARK = '<svg class="mark" viewBox="0 0 30 30"><path d="M0 0h24v17h-6V6H6v12h11v6H0zM21 21h9v9h-9z"/></svg>', CHECK = line('<path class="check" d="M11 25.5l9.2 9L37.5 14.5" pathLength="1"/>'), HANDS = line('<path d="M24 11v13.5l8.5 5.5"/>');
export const ICE = line([0, 60, 120, 180, 240, 300].map((a) => `<path transform="rotate(${a} 24 24)" d="M24 24V6.5M18.6 9.4L24 14.8l5.4-5.4"/>`).join(""), 2.7), PHONE = line('<rect x="14.5" y="6.5" width="19" height="35" rx="4.6"/><path d="M21.6 36h4.8"/>', 2.8), OWNER = line('<circle cx="24" cy="17.5" r="7"/><path d="M10.5 39c1.6-7.4 6.8-11 13.5-11s11.9 3.6 13.5 11"/>', 2.9);
export const number = (s, unit) => `<strong style="--n:${Math.max(3, s.length)}">${s}</strong><small>${unit}</small>`;
