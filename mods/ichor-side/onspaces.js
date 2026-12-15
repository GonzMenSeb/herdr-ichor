// Agents on their spaces: which space row each agent belongs to, the logo stacks
// that show them there, and the words its rows use. Shared by the sidebar's
// spaces and agents lists and by the ichor-map dialog. Part of herdr-ichor.
// MIT License. Copyright 2026 Sebastián Mendoza González.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { panes, spaces } from "herdr";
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
export function labelsFor(list) {
  const leads = new Map();
  for (const pane of panes()) {
    if (!pane.terminal) continue;
    const lead = leads.get(pane.tab);
    if (!lead || (!lead.program?.agent && (pane.program?.agent || (!lead.focused && pane.focused)))) leads.set(pane.tab, pane);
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
