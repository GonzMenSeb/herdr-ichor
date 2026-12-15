// Agents on their spaces: which space row each agent belongs to, the logo stacks
// that show them there, and the words its rows use. Shared by the sidebar's
// spaces and agents lists and by the map dialog. Part of herdr-ichor.
// MIT License. Copyright 2026 Sebastián Mendoza González.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, knownAgents, panes, spaces } from "herdr";
import { agentIcon } from "./ichor.js";

export const rank = { blocked: 4, done: 3, working: 2, idle: 1 };
export const urgency = status => rank[status] ?? 0;

export function age(ms) {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

// Keep the same title rules as the shipped Agents list.
const clean = s => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]️?(?=\s)|(?!(?:\p{Emoji}️|[#*]⃣))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

// Each agent's words: its tab's name, or the program's live title when the tab
// has no name of its own or holds several agents.
const agentish = p => Boolean(p?.program?.agent || agentKeys.has(p?.program?.key));

export function labelsFor(list) {
  const leads = new Map();
  for (const pane of panes()) {
    if (!pane.terminal) continue;
    const lead = leads.get(pane.tab);
    if (!lead || (!agentish(lead) && (agentish(pane) || (!lead.focused && pane.focused)))) leads.set(pane.tab, pane);
  }
  const tabs = new Map(spaces().flatMap(s => s.tabs).map(tab => [tab.id, tab]));
  const counts = new Map();
  for (const a of list) counts.set(a.tab, (counts.get(a.tab) ?? 0) + 1);
  const labels = new Map();
  const seen = new Map();
  for (const a of list) {
    const tab = tabs.get(a.tab);
    const many = counts.get(a.tab) > 1;
    const lead = many ? a : leads.get(a.tab);
    const program = lead?.program?.name;
    const live = clean(lead?.title);
    const path = /^[~/]|^[A-Za-z]:\\/.test((lead?.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
    const telling = live && live !== (lead?.terminal ?? lead?.address) && live !== program && !path && !live.includes("@") && live.toLowerCase() !== lead?.program?.key;
    const label = tab ? ((tab.name === program || !tab.named || many) && telling ? live : tab.name) : a.title || a.program?.name || "";
    const detail = /^\d+$/.test(label) ? null : label;
    const key = JSON.stringify([a.space_name, detail]);
    seen.set(key, (seen.get(key) ?? 0) + 1);
    labels.set(a.address, { label, detail, key });
  }
  for (const entry of labels.values()) {
    if (entry.detail === null && seen.get(entry.key) > 1) entry.detail = entry.label;
  }
  return labels;
}

// The words a row shows for an agent: what it's on, else its program's name.
export function taskOf(a, labels) {
  const entry = labels.get(a.address);
  const label = entry?.detail ?? entry?.label ?? "";
  return /^\d+$/.test(label) || !label ? a.program?.name || label || "Agent" : label;
}

// Herdr marks a program as an agent only once it reports, so silent ones are found by the program
// table's agent keys (knownAgents), loaded once per view.
let agentKeys = new Set();
export function loadAgentKeys(cx) {
  cx.spawn(async cx => {
    try {
      agentKeys = new Set((await knownAgents()).map(a => a.key));
      cx.notify();
    } catch { cx.timer.after(60000, cx => loadAgentKeys(cx)); }
  });
}

// Terminals running a recognised agent program that never reported a status, shaped like agents()
// entries: status null (neutral), no age, `silent` set. Sub-agents have no pane, so never come here.
export function silentAgents(listed, ps = panes()) {
  const known = new Set(listed.flatMap(a => [a.address, a.pane]));
  const where = new Map(spaces().flatMap(s => s.tabs.map(tab => [tab.id, { s, tab }])));
  return ps.flatMap(p => {
    const at = where.get(p.tab);
    if (!p.terminal || !agentish(p) || p.status || p.app || known.has(p.terminal) || known.has(p.pane) || !at) return [];
    return [{ address: p.terminal, pane: p.pane, space: at.s.id, space_name: at.s.name, tab: p.tab, tab_index: at.tab.index,
      tab_name: at.tab.name, status: null, since: null, app: null, program: p.program, title: p.title, pane_name: p.name,
      seq: 0, pinned: false, focused: p.focused, silent: true }];
  });
}

// agents() plus the silent ones, back in space, tab, pane order.
export function everyAgent(ps = panes()) {
  const list = agents();
  const silent = silentAgents(list, ps);
  if (!silent.length) return list;
  const space = new Map(spaces().map((s, i) => [s.id, i]));
  const spot = new Map(ps.map((p, i) => [p.pane, i]));
  return [...list, ...silent].sort((x, y) => space.get(x.space) - space.get(y.space) || x.tab_index - y.tab_index
    || (spot.get(x.pane) ?? 0) - (spot.get(y.pane) ?? 0));
}

const inside = (cwd, folder) => Boolean(cwd && folder) && (cwd === folder || cwd.startsWith(folder.replace(/\/+$/, "") + "/"));

// Space id -> its agents, most urgent first. An agent started in a checkout
// whose pane has since moved into one of that checkout's linked worktrees
// belongs to the worktree's row. `trees`: worktree space id -> { parent, folder }.
export function agentsBySpace(list, trees = {}) {
  const ps = new Map(panes().map(p => [p.pane, p]));
  const out = new Map();
  for (const a of list) {
    let home = a.space;
    const cwd = ps.get(a.pane)?.cwd;
    let best = "";
    for (const [id, tree] of Object.entries(trees)) {
      if (tree.parent !== a.space && trees[a.space]?.parent !== tree.parent) continue;
      if (inside(cwd, tree.folder) && tree.folder.length > best.length) { best = tree.folder; home = id; }
    }
    if (!out.has(home)) out.set(home, []);
    out.get(home).push(a);
  }
  for (const group of out.values()) group.sort((x, y) => urgency(y.status) - urgency(x.status) || y.seq - x.seq);
  return out;
}

// Up to `max` logos, most urgent first, then "+N". Each keeps its own beat
// (blocked) or dimming (idle) inside a fixed slot.
export function logoStack(t, list, { max = 3, size = 14, slot = 16 } = {}) {
  const shown = list.slice(0, max);
  return h_flex().flex_none().gap(1).items_center()
    .children(shown.map(a => agentIcon(t, a.program, a.status, { slot, size }) ?? div().size(slot)))
    .when(list.length > max, el => el.child(div().flex_none().ml(2).text_size(10.5).text_color(t.dim).child(`+${list.length - max}`)));
}
