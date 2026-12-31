// One site through its dated pictures: a slider over the years, a play button, and a switch between the
// site's own frame and the wider satellite frame. Pictures are listed by build/photo_years.mjs.
import {h, isWebUrl} from "./ui.mjs";

const STEP_MS = 1100;
const across = metres => { const mi = metres / 1609.34; return `${mi < 10 ? mi.toFixed(1) : Math.round(mi)} miles across`; };
export const SETS = [["near", "Aerial", "m"], ["sat", "Satellite", "w"]];

/** What a picture shows, in one line. */
export function describe(shot, source, metres) {
  return [shot.l, metres ? across(metres) : null, source?.infrared ? "false color, growing plants are red" : null].filter(Boolean).join(", ");
}

/** The viewer, opened on the oldest picture, or on the newest with `newest`. `lazy` leaves that picture until it is near the screen. */
export function timeline(entry, sources, name, {lazy = false, newest = false} = {}) {
  const sets = SETS.filter(([key]) => entry[key]?.length);
  let [key, , size] = sets[0], at = 0, timer = null, asked = 0;
  const img = h("img", {width: 560, height: 350, decoding: "async", loading: lazy ? "lazy" : null});
  const gone = h("p.nophoto", {hidden: true}, "This picture could not be loaded.");
  const big = h("output.tl-year"), cap = h("span"), credit = h("span");
  const range = h("input", {type: "range", min: 0, step: 1, "aria-label": `Year of the picture of ${name}`, oninput: () => { stop(); show(Number(range.value)); }});
  const ends = [h("span"), h("span")];
  const play = h("button.tl-play", {type: "button", onclick: () => timer ? stop() : start()});
  const tabs = sets.length > 1 ? sets.map(([k, label, s]) => h("button", {type: "button", onclick: () => { stop(); [key, size] = [k, s]; open(); }}, label)) : [];
  const shots = () => entry[key];

  const label = () => { play.textContent = timer ? "Pause" : "Play"; play.setAttribute("aria-label", `${timer ? "Pause" : "Play"} the years at ${name}`); };
  const stop = () => { clearTimeout(timer); timer = null; label(); };
  async function start() {
    if (at === shots().length - 1) show(0);
    const mine = timer = setTimeout(() => {}, 0);         // marks the run as playing while the first picture loads
    label();
    await ready(shots()[at].f);
    if (timer === mine) timer = setTimeout(tick, STEP_MS);
  }
  async function tick() {
    if (!box.isConnected) return stop();
    const next = at + 1, mine = timer;
    await ready(shots()[next].f);                        // a slow picture holds the clock, so no year is skipped
    if (timer !== mine) return;
    show(next);
    if (next === shots().length - 1) return stop();
    timer = setTimeout(tick, STEP_MS);
  }
  const ready = f => { const pre = new Image(); pre.src = f; return pre.decode().catch(() => {}); };

  function show(k) {
    at = k;
    const shot = shots()[k], source = sources[shot.s], turn = ++asked;
    range.value = k;
    range.setAttribute("aria-valuetext", String(shot.y));
    big.textContent = shot.y;
    cap.textContent = describe(shot, source, entry[size]);
    credit.replaceChildren(source ? isWebUrl(source.url) ? h("a", {href: source.url, target: "_blank", rel: "noopener"}, source.credit) : source.credit : "");
    img.alt = `${name} in ${shot.y}, seen from above`;
    gone.hidden = true; img.hidden = false;
    if (!img.getAttribute("src")) { img.src = shot.f; return; }
    // The old year stays until the new one can be drawn, so dragging does not flash.
    ready(shot.f).then(() => { if (turn === asked) img.src = shot.f; });
  }
  function open() {
    const list = shots();
    range.max = list.length - 1;
    ends[0].textContent = list[0].y; ends[1].textContent = list.at(-1).y;
    tabs.forEach((b, i) => b.setAttribute("aria-pressed", String(sets[i][0] === key)));
    show(newest ? list.length - 1 : 0);
  }
  img.addEventListener("error", () => { img.hidden = true; gone.hidden = false; });
  const box = h("figure.tl", h(".tl-frame", img, gone, big, tabs.length ? h(".tl-sets", {role: "group", "aria-label": "Kind of picture"}, tabs) : null),
    h(".tl-bar", play, ends[0], range, ends[1]), h("figcaption", cap, " · ", credit));
  label();
  open();
  return box;
}
