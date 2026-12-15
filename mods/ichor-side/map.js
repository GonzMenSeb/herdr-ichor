// The map: every machine, space and agent at once, in a dialog. A column per
// machine; each space with agents is a card listing them, most urgent first,
// and quiet spaces are chips at the column's foot. Click a card to go to its
// space, an agent to focus its pane; Esc, ctrl-shift-m or the x closes it.
// Opened with `mod.open {name: "ichor-side"}` (mod.json's overlay) or the
// sidebar's map button. Part of herdr-ichor.
// MIT License. Copyright 2026 Sebastián Mendoza González.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, props, run, shared, spaces } from "herdr";
import { COLUMNS, MAP, WORKTREE, agentIcon, alpha, tones } from "./ichor.js";
import { age, agentsBySpace, everyAgent, labelsFor, taskOf, urgency } from "./onspaces.js";
import { coreMachines, spaceTile } from "./spaces.js";

export class AgentMap {
  constructor(cx) {
    this.machines = [];
    cx.spawn(async cx => {
      try { this.machines = (await coreMachines()) ?? []; } catch {}
      cx.notify();
    });
    cx.timer.every(30000, cx => cx.notify());
  }

  close() {
    const id = props()?.overlay;
    if (id) closeOverlay(id);
  }

  go(command, args) {
    run(command, args);
    this.close();
  }

  card(t, s, own, tree, labels, now, colors) {
    const c = tones(t);
    const calls = own.some(a => a.status === "blocked");
    const title = h_flex().h(30).px(10).gap(8).items_center()
      .when(Boolean(tree), el => el.child(svg(WORKTREE).size(14).flex_none().text_color(t.ansi8 ?? t.muted))
        .child(div().min_w(0).truncate().text_size(12.5).text_color(t.muted).child(s.name))
        .when(Boolean(s.branch), el => el.child(div().flex_none().max_w(110).truncate().text_size(11).text_color(t.dim).child(s.branch))))
      .when(!tree, el => el.child(spaceTile(t, s.name, colors[s.id], 18, 10.5, s.active))
        .child(div().min_w(0).truncate().text_size(13).text_color(s.active ? t.accent : t.foreground).child(s.name)))
      .child(div().flex_1())
      .child(div().flex_none().text_size(11).text_color(t.dim).child(`${own.length} agent${own.length === 1 ? "" : "s"}`));
    return v_flex().id(`map-space-${s.id}`).flex_none().pb(4).rounded(9).bg(c.card).border_1()
      .border_color(calls ? alpha(t.blocked, 0.35) : s.active ? alpha(t.accent, 0.25) : c.cardLine)
      .cursor_pointer().hover(h => h.bg(t.hover))
      .on_click(() => this.go("space.select", { id: s.id }))
      .child(title)
      .children(own.map(a => {
        const task = taskOf(a, labels);
        return h_flex().id(`map-agent-${a.address}`).h(28).mx(4).pl(8).pr(8).gap(8).items_center().rounded(6)
          .when(a.status === "blocked", el => el.bg(alpha(t.blocked, 0.06)))
          .hover(h => h.bg(t.selected))
          .on_click((_e, cx) => { cx.stop_propagation(); this.go("pane.focus", { pane: a.pane }); })
          .child(agentIcon(t, a.program, a.status, { slot: 16, size: 14 }) ?? div().size(16))
          .child(div().flex_1().min_w(0).truncate().text_size(12.5)
            .text_color(a.focused ? t.accent : a.status === "idle" ? t.dim : t.foreground).child(task))
          .child(a.status === "blocked" ? div().flex_none().text_size(11).text_color(t.blocked).child("needs you")
            : div().flex_none().text_size(11).text_color(t.dim).child(a.since ? age(now - a.since) : ""));
      }));
  }

  column(t, m, own, bySpace, trees, labels, now, colors) {
    const c = tones(t);
    const state = m ? this.machines.find(k => k.name === m)?.state : "connected";
    const count = own.reduce((n, s) => n + (bySpace.get(s.id)?.length ?? 0), 0);
    const top = s => (bySpace.get(s.id) ?? []).reduce((x, a) => Math.max(x, urgency(a.status)), 0);
    const busy = own.filter(s => bySpace.get(s.id)?.length).sort((x, y) => top(y) - top(x));
    const quiet = own.filter(s => !bySpace.get(s.id)?.length);
    const glyph = div().relative().flex_none()
      .child(svg(m ? "mods/workspace-chrome/server.svg" : COLUMNS).size(15).flex_none().text_color(t.muted))
      .when(Boolean(m), el => el.child(div().absolute().right(-3).bottom(-2).size(7).rounded_full().border_1()
        .when(state === "connected", d => d.border_color(t.background).bg(c.online))
        .when(state !== "connected", d => d.border_color(t.dim).bg(t.background))));
    return v_flex().flex_1().min_w(0).gap(8)
      .child(h_flex().h(28).px(4).gap(8).items_center().text_size(12.5).font_medium().text_color(t.foreground)
        .child(glyph)
        .child(div().min_w(0).truncate().child(m ?? "This computer"))
        .when(Boolean(m), el => el.child(div().flex_none().px(4).rounded(4).border_1().border_color(t.border)
          .text_size(9).font_semibold().text_color(t.muted).child("SSH")))
        .child(div().flex_1())
        .child(div().flex_none().text_size(11).font_normal().text_color(t.dim).child(`${count} agent${count === 1 ? "" : "s"}`)))
      .children(busy.map(s => this.card(t, s, bySpace.get(s.id), Boolean(trees[s.id]), labels, now, colors)))
      .when(!busy.length, el => el.child(div().px(4).text_size(12).text_color(t.dim).child("No agents running here.")))
      .when(quiet.length > 0, el => el
        .child(div().mt(4).px(4).text_size(11.5).text_color(c.heading).child(`${quiet.length} quiet`))
        .child(h_flex().flex_wrap().gap(5).px(2).children(quiet.map(s => h_flex().id(`map-quiet-${s.id}`)
          .h(24).pl(4).pr(8).gap(6).items_center().rounded(6).bg(c.card).border_1().border_color(c.cardLine)
          .text_size(12).text_color(t.muted).cursor_pointer().hover(h => h.bg(t.hover).text_color(t.foreground))
          .on_click(() => this.go("space.select", { id: s.id }))
          .child(trees[s.id] ? svg(WORKTREE).size(12).flex_none() : spaceTile(t, s.name, colors[s.id], 15, 9, s.active))
          .child(div().max_w(120).truncate().child(s.name))))));
  }

  render(t) {
    const c = tones(t);
    const sp = spaces();
    const list = everyAgent();
    const trees = shared("ichor.worktrees") ?? {};
    const colors = shared("space.colors") ?? {};
    const bySpace = agentsBySpace(list, trees);
    const labels = labelsFor(list);
    const now = Date.now();
    const names = [null, ...[...new Set([...sp.map(s => s.machine).filter(Boolean), ...this.machines.map(m => m.name)])].sort()];
    const needs = list.filter(a => a.status === "blocked").length;
    const n = (k, word) => `${k} ${word}${k === 1 ? "" : "s"}`;
    return v_flex().size_full().bg(t.background).text_color(t.foreground)
      .child(h_flex().h(46).flex_none().px(18).gap(10).items_center().border_b(1).border_color(c.hairline)
        .child(svg(MAP).size(15).flex_none().text_color(t.muted))
        .child(div().flex_none().text_size(13.5).font_medium().child("Map"))
        .child(div().min_w(0).truncate().text_size(12).text_color(t.dim)
          .child(`${n(names.length, "machine")} · ${n(sp.length, "space")} · ${n(list.length, "agent")}`))
        .when(needs > 0, el => el.child(div().flex_none().text_size(12).text_color(t.blocked).child(`· ${needs} ${needs === 1 ? "needs" : "need"} you`)))
        .child(div().flex_1())
        .child(div().flex_none().px(6).py(1).rounded(4).border_1().border_color(t.border).text_size(10.5).text_color(t.dim).child("ctrl-shift-m"))
        .child(h_flex().id("map-close").size(26).flex_none().items_center().justify_center().rounded(6).text_color(t.dim)
          .hover(h => h.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip("Close (Esc)")
          .on_click(() => this.close()).child(svg("mods/workspace-chrome/x.svg").size(15))))
      .child(div().id("map-body").flex_1().min_h(0).overflow_y_scroll()
        .child(h_flex().items_start().gap(16).p(18)
          .children(names.map(m => this.column(t, m, sp.filter(s => (s.machine ?? null) === m), bySpace, trees, labels, now, colors)))));
  }
}
