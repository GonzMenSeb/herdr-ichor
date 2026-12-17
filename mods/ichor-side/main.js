// Adapted from Herdr's mods/sheet-side (Apache-2.0), main.js, Herdr 0.1.21.
// Changes: the Spaces and Agents headings are sentence case at 12.5 px in a
// quiet grey with their count a step fainter and a hairline running to their
// buttons, and "need you" in alarm; the spaces list has no gap between rows
// (machine cards space themselves); buttons and rows use 6 px
// corners; the search field is a magnifier and its words, no shortcut; the
// toggle, This computer and Settings use Ichor's columns and gear glyphs in fog;
// a map button beside the toggle opens the map; no line over the footer (the layout draws it); the machines popup opens this
// mod. The sidebar's parts, its commands and its fold/hide behaviour are unchanged.

import { View, div } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { checking, hc, layout, openOverlay, props, run, setShared, shared, spaces, theme, updates, window } from "herdr";
import { AgentList, groupedBySpace } from "./agents.js";
import { SidebarMenu, icon } from "./menus.js";
import { SpaceList } from "./spaces.js";
import { everyAgent, loadAgentKeys } from "./onspaces.js";
import { AgentMap } from "./map.js";
import { COLUMNS, GEAR, MAP, heading, tones } from "./ichor.js";
import { SIDEBAR, DEFAULT_SIDEBAR_WIDTH, expanded, findNode, sidebarMode, rememberWidth, toggleSidebar } from "./sidebar.js";

export default class SheetSide extends View {
  init(_props, cx) {
    const options = props();
    if (options?.menu) { this.menu = new SidebarMenu(options, cx); return; }
    const persist = !checking();
    if (persist) loadAgentKeys(cx);
    if (options?.map) { this.map = new AgentMap(cx); return; }
    this.part = options?.part ?? "spaces";
    if (this.part === "spaces") {
      this.spaces = new SpaceList(cx, persist);
      this.scroll = ScrollHandle.new();
    } else if (this.part === "agents") {
      this.agents = new AgentList(cx, persist);
      if (shared("herd.enabled") && persist && !shared("herd.discoveryDismissed")) {
        const refresh = cx => {
          if (!window()?.visible || this.loadingHerd || this.herdUnsupported || shared("herd.discoveryDismissed")) return;
          this.loadingHerd = true;
          cx.spawn(async cx => {
            try {
              const result = await hc(["--json", "network", "status"]);
              let status = null;
              try { status = JSON.parse(result.stdout || result.stderr); } catch {}
              if (result.code !== 0) {
                const kind = status?.error?.kind;
                if (!status || ["usage", "unknown_method", "method_not_found"].includes(kind)) {
                  this.herdUnsupported = true;
                }
                return;
              }
              this.unpaired = status.joined === false && status.sync_state !== "removed";
              if (status.joined) setShared("herd.discoveryDismissed", true);
              cx.notify();
            } catch {} finally { this.loadingHerd = false; }
          });
        };
        refresh(cx);
        cx.timer.every(60000, refresh);
      }
    }
  }

  button(t, id, glyph, label, action, { size = 15, color = t.dim } = {}) {
    return h_flex().id(id).size(26).flex_none().items_center().justify_center().rounded(6)
      .text_color(color).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip(label)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action).child(icon(glyph, size));
  }

  search(t) {
    return h_flex().id("sheet-search").h(30).flex_1().min_w(0).items_center().px(10).gap(8).rounded(8)
      .bg(t.hover).text_color(t.dim).hover(s => s.bg(t.selected).text_color(t.foreground)).cursor_pointer()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(() => run("app.palette"))
      .child(icon("search", 15))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).child("Search or run"));
  }

  top(t, narrow, mac) {
    const label = narrow ? "Expand sidebar" : sidebarMode() === "hide" ? "Hide sidebar" : "Fold sidebar";
    const toggle = this.button(t, "sheet-sidebar-toggle", COLUMNS, label, toggleSidebar, { size: 14, color: t.muted });
    // The map of every machine, space and agent (also ctrl-shift-m).
    const map = this.button(t, "sheet-map", MAP, "Map of your agents (ctrl-shift-m)", () => run("mod.open", { name: "ichor-side" }), { size: 14, color: t.muted });
    const hasLights = mac && !window()?.fullscreen;
    if (narrow) {
      // The bottom expand button stays clear of the native title bar at any zoom.
      const rail = h_flex().size_full().justify_center();
      return hasLights && window()?.titlebar === "none" ? rail : rail.pt(11).items_center().child(toggle);
    }

    // The window buttons take this row's left side, so the search field sits under them.
    if (hasLights) return h_flex().size_full().pt(1).pr(10).gap(2).items_center().justify_end().child(map).child(toggle);
    return h_flex().size_full().pt(1).pl(12).pr(10).gap(8).items_center().child(this.search(t)).child(h_flex().flex_none().gap(2).child(map).child(toggle));
  }

  // "Agents 12": the window has no status row to count them. Grouped by space, no
  // "Needs you" group says how many need you, so the heading does.
  // By priority, working and idle agents sit on their spaces, so the heading
  // counts them: "2 working · 3 idle".
  agentsHeading(t, list) {
    const needs = groupedBySpace() ? list.filter(a => a.status === "blocked").length : 0;
    const el = heading(t, "Agents", list.length || null);
    if (needs > 0) return el.child(div().flex_none().text_size(11.5).text_color(t.blocked).child(`${needs} ${needs === 1 ? "needs" : "need"} you`));
    if (groupedBySpace()) return el;
    const working = list.filter(a => a.status === "working").length, idle = list.filter(a => a.status === "idle").length;
    const silent = list.filter(a => a.silent).length;
    const sum = [working ? `${working} working` : "", idle ? `${idle} idle` : "", silent ? `${silent} silent` : ""].filter(Boolean).join(" \u00b7 ");
    return sum ? el.child(div().flex_none().text_size(11.5).text_color(tones(t).count).child(sum)) : el;
  }

  footer(t, narrow) {
    const machine = spaces().find(s => s.active)?.machine ?? null;
    const label = machine ?? "This computer";
    const openMachines = () => openOverlay({ mod: "ichor-side", kind: "popup", width: 220, height: 320,
      props: { menu: "machines" } });
    const { app, mode } = updates();
    const settings = this.button(t, "sheet-settings", GEAR, "Settings", () => run("app.settings"), { size: 13, color: t.muted })
      .relative().when(Boolean(app.ready || (app.available && !(mode === "auto" && app.downloading))), el => el.child(div().absolute().top(3).right(3).size(5).rounded_full().bg(t.accent)));
    if (narrow) return h_flex().size_full().items_center().justify_center()
      .child(this.button(t, "sheet-machines", machine ? "server" : COLUMNS, label, openMachines, { size: 13, color: t.muted }).w(22))
      .child(settings.w(22));

    return h_flex().size_full().pl(8).pr(7).items_center().justify_between()
      .child(h_flex().id("sheet-machines").h(28).min_w(0).px(8).gap(9).items_center().rounded(6)
        .text_size(12.5).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().on_click(openMachines)
        .child(icon(machine ? "server" : COLUMNS, 13))
        .child(div().min_w(0).truncate().child(label)).child(icon("chevron-down", 12)))
      .child(settings);
  }

  revealSpace() {
    if (this.spaces.activeAt >= 0) this.scroll.scroll_to_item(this.spaces.activeAt);
  }

  cancelSpaceDrag(cx) {
    if (this.spaces.pressed === null) return;
    this.spaces.pressed = this.spaces.over = null;
    cx.notify();
  }

  spaceList(t, narrow, mac) {
    const searchRow = mac && !narrow && !window()?.fullscreen;
    const allSpaces = spaces();
    const spaceRows = this.spaces.rows(t, narrow, allSpaces);
    const active = allSpaces.find(s => s.active)?.id;
    if (active !== this.revealed || this.spaces.activeAt !== this.revealedAt || this.narrow !== narrow) {
      this.revealed = active;
      this.revealedAt = this.spaces.activeAt;
      this.narrow = narrow;
      this.revealSpace();
    }
    return v_flex().size_full().min_h(0).text_size(13)
      .on_window_mouse_move((e, cx) => {
        if (e.pressed_button !== "left") this.cancelSpaceDrag(cx);
      })
      .when(searchRow, el => el.child(h_flex().flex_none().pl(12).pr(10).child(this.search(t))))
      .child((narrow ? h_flex().h(24).flex_none().items_center().justify_center() : heading(t, "Spaces", allSpaces.length).mb(6)).mt(10)
        .child(this.button(t, "sheet-new-space", "plus", "New space", () => run("space.new"))))
      .child(v_flex().id("sheet-spaces").flex_1().min_h(0).px(narrow ? 0 : 8)
        .overflow_y_scrollbar().mode("hover").track_scroll(this.scroll)
        .on_size_change((_size, cx) => {
          if (this.spaces.activeAt < 0) return;
          this.revealSpace();
          cx.notify();
        })
        .on_mouse_up("left", (_e, cx) => {
          const { pressed, over } = this.spaces;
          if (pressed !== null && over !== null && pressed !== over) {
            const index = spaces().findIndex(s => s.id === over);
            if (index !== -1) run("space.move", { id: pressed, index: index + 1 });
          } else if (pressed !== null && pressed === over) run("space.select", { id: pressed });
          this.cancelSpaceDrag(cx);
        })
        .children(spaceRows));
  }

  herdDiscovery(t) {
    return v_flex().id("herd-discovery").flex_none().mx(8).mb(7).p(8).gap(4).rounded(8)
      .bg(t.raised).border_1().border_color(t.border)
      .child(h_flex().items_start().gap(5)
        .child(div().flex_1().min_w(0).font_medium().text_size(12).text_color(t.foreground).child("Reach your spaces from anywhere"))
        .child(this.button(t, "herd-discovery-dismiss", "x", "Dismiss herd setup", () => setShared("herd.discoveryDismissed", true)).size(19)))
      .child(div().text_size(11.5).line_height("15px").text_color(t.muted).child("Pair your phone or other computers without SSH config."))
      .child(div().id("herd-discovery-setup").self_start().px(7).py(3).rounded(5).bg(t.hover).text_size(11.5)
        .text_color(t.foreground).cursor_pointer().hover(s => s.bg(t.selected))
        .on_click(() => run("mod.open", { name: "machine-add" })).child("Set up"));
  }

  agentList(t, narrow) {
    const grouped = groupedBySpace();
    const all = everyAgent();
    const sort = this.button(t, "sheet-agent-sort", grouped ? "layers" : "clock",
      `Sort agents: ${grouped ? "Grouped by space" : "Priority"}`,
      () => openOverlay({ mod: "agents", kind: "popup", width: 200, height: 140, props: { sortMenu: true } }), { size: 13, color: t.muted });
    return v_flex().size_full().min_h(0).text_size(13)
      .when(!narrow, el => el.child(this.agentsHeading(t, all).mt(11).mb(2).child(sort)))
      .when(!narrow && all.length === 0, el => el.child(div().px(16).text_size(12).line_height("18px").text_color(t.dim)
        .tooltip("Older versions and agents inside tmux may not report it.")
        .child("Agents show up here once they report their status.")))
      .child(v_flex().id("sheet-agents").flex_1().min_h(0).px(narrow ? 0 : 8)
        .overflow_y_scrollbar().mode("hover").children(this.agents.rows(t, narrow, all)))
      .when(!narrow && this.unpaired && !shared("herd.discoveryDismissed"), el => el.child(this.herdDiscovery(t)))
      .when(narrow, el => el.child(h_flex().h(28).flex_none().items_center().justify_center()
        .child(div().id("sheet-agents-expand").text_color(t.dim).hover(s => s.text_color(t.foreground)).tooltip("Expand sidebar")
          .on_click(toggleSidebar).child("»"))));
  }

  render() {
    const t = theme();
    if (this.menu) return this.menu.render(t);
    if (this.map) return this.map.render(t);
    const root = layout();
    const node = findNode(root, SIDEBAR.id);
    const width = node?.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
    const narrow = !expanded(width);
    if (this.part === "top") rememberWidth(root, node);
    switch (this.part) {
      case "top": return this.top(t, narrow, window()?.platform === "macos");
      case "foot": return this.footer(t, narrow);
      case "agents": return this.agents ? this.agentList(t, narrow) : div().size_full();
      default: return this.spaces ? this.spaceList(t, narrow, window()?.platform === "macos") : div().size_full();
    }
  }
}
