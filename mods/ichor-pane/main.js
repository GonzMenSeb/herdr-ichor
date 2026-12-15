// Adapted from Herdr's mods/sheet-pane (Apache-2.0), main.js, Herdr 0.1.21.
// Changes: the program's own logo carries the status, with no dot: it beats
// (native size loop) while the agent needs you, next to "needs you" in alarm,
// stays still while working or done, and sits back at 45 % while idle; the spinner and pill are gone; when the pane's folder is a linked git worktree, the
// branch gets the Ichor worktree glyph. That check runs `git rev-parse` once
// per folder (on the space's machine) and never during `herdr-app check`.

import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { panes, props, run, theme, home, spaces, exec, checking } from "herdr";
import { agentIcon, WORKTREE } from "./ichor.js";

function folder(cwd) {
  if (!cwd) return "";
  const h = home();
  return cwd === h ? "~" : cwd.startsWith(h + "/") ? "~" + cwd.slice(h.length) : cwd;
}

function programInk(theme, background) {
  const rgb = [1, 3, 5].map(i => parseInt(background.slice(i, i + 2), 16));
  const linear = channel => {
    const srgb = channel / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  const light = 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
  const black = (light + 0.05) / 0.05;
  const white = 1.05 / (light + 0.05);
  const ink = black >= white ? 0 : 255;
  const mix = weight => "#" + rgb.map(channel =>
    Math.round(channel + (ink - channel) * weight).toString(16).padStart(2, "0")
  ).join("");
  const foreground = mix(1);
  return {
    ...theme, foreground, muted: foreground, dim: mix(0.78), hover: mix(0.12),
    accent: foreground, working: foreground, blocked: foreground, done: foreground,
  };
}

export default class Pane extends View {
  init() {
    this.hovered = false;
    this.place = null; // [machine, folder] last looked at
    this.linked = false; // that folder is a linked worktree
  }

  // A linked worktree's git dir differs from its repo's common dir. Asked once
  // per folder; a new folder asks again. Git's own answer only, no polling.
  lookAt(p, cx) {
    const machine = spaces().find(s => s.tabs.some(tab => tab.id === p.tab))?.machine ?? null;
    const place = JSON.stringify([machine, p.cwd ?? "", Boolean(p.branch)]);
    if (place === this.place) return;
    this.place = place;
    this.linked = false;
    if (!p.cwd || !p.branch || checking()) return;
    const cwd = p.cwd;
    cx.spawn(async cx => {
      try {
        const opts = { cwd, on: machine, timeout: 5000 };
        const [dir, common] = await Promise.all([
          exec("git", ["rev-parse", "--path-format=absolute", "--git-dir"], opts),
          exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], opts),
        ]);
        if (this.place !== place) return;
        const linked = dir.code === 0 && common.code === 0 && dir.stdout.replace(/\n$/, "") !== common.stdout.replace(/\n$/, "");
        if (linked !== this.linked) { this.linked = linked; cx.notify(); }
      } catch {}
    });
  }

  button(t, id, icon, command, args) {
    return div()
      .id(id)
      .p(3)
      .rounded(4)
      .text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        run(command, args);
      })
      .child(svg(`mods/pane/${icon}.svg`).size(14));
  }

  render(cx) {
    const pane = props()?.pane;
    const all = panes();
    const p = all.find(p => p.pane === pane);
    if (!p) return div();
    if (p.terminal) this.lookAt(p, cx);
    const base = theme();
    const background = p.program_background;
    const t = background ? programInk(base, background) : base;
    // A program that sets no title leaves the terminal's address ("t16"): that isn't a name.
    const title = p.title && p.title !== p.terminal && !/^t\d+$/.test(p.title) ? p.title : null;
    const name = p.name || ((p.program?.agent || p.program?.shell) && p.program.name) || title || p.program?.name || "terminal";
    const pic = p.program?.icon || p.program?.agent ? agentIcon(t, p.program, p.status, { slot: 18, size: 14, color: p.focused ? t.foreground : t.muted }) : null;
    const st = p.status;
    return h_flex()
      .id(`pane-head-${pane}`)
      .size_full()
      .px(11)
      .gap(8)
      .items_center()
      .border_b(1)
      .border_color(t.border.slice(0, 7) + "4d")
      .when(!background, el => el.bg(t.background))
      .text_size(12)
      .on_hover((hovered, cx) => { this.hovered = hovered; cx.notify(); })
      .on_click(() => run("pane.focus", { pane }))
      .when(Boolean(pic), (el) => el.child(div().flex_none().child(pic)))
      .child(div().flex_none().truncate().max_w(260).font_medium().text_color(p.focused ? t.foreground : t.muted).child(name))
      .when(p.zoomed, el => el.child(h_flex().id(`ph-zoomed-${pane}`).flex_none().h(20).px(7).gap(5).items_center().rounded(6)
        .bg(t.accent.slice(0, 7) + "24").text_size(11).font_medium().text_color(t.accent).cursor_pointer()
        .hover(s => s.bg(t.accent.slice(0, 7) + "38")).tooltip("Show all panes")
        .on_click((_e, cx) => { cx.stop_propagation(); run("pane.zoom", { pane }); })
        .child(svg("mods/pane/unzoom.svg").size(12))
        .child(`Zoomed · ${all.filter(o => o.tab === p.tab).length} panes`)))
      .child(h_flex().id(`ph-place-${pane}`).flex_1().min_w(0).gap(4).items_center().text_size(12).text_color(p.focused ? t.muted : t.dim)
        .child(div().min_w(0).truncate().child(folder(p.cwd)))
        .when(Boolean(p.branch), el => el
          .child(div().flex_none().child("·"))
          .when(this.linked, el => el.child(svg(WORKTREE).size(13).flex_none()).tooltip("Linked worktree"))
          .child(div().min_w(0).truncate().child(p.branch))))
      .when(st === "blocked", el => el.child(div().flex_none().text_size(12).text_color(t.blocked).child("needs you")))
      .when(this.hovered, el => el
        .child(this.button(t, `ph-r-${pane}`, "split-right", "pane.split", { direction: "right", pane }))
        .child(this.button(t, `ph-d-${pane}`, "split-down", "pane.split", { direction: "down", pane }))
        .child(this.button(t, `ph-z-${pane}`, p.zoomed ? "unzoom" : "zoom", "pane.zoom", { pane }))
        .child(this.button(t, `ph-x-${pane}`, "close", "pane.close", { pane })));
  }
}
