// Ported from vscode-gitblame src/git/stream-parsing.ts
// (MIT, Copyright (c) 2015 Wade Anderson; see ./../LICENSE).
// Source: github.com/Sertion/vscode-gitblame, version 14.0.0 (commit a787912).
// Changes: takes a string instead of a Node Buffer and is a synchronous
// generator (no streams, no async iteration: Herdr's exec returns the whole
// stdout). Added StreamParser, which keeps the open commit block and any
// partial last line between chunks, so output can also be fed in pieces.
// The parsing rule itself is the original's.

import { splitChunk } from "../string-stuff/split.js";
import { Commit } from "./Commit.js";
import { FileAttachedCommit } from "./FileAttachedCommit.js";

/**
 * Here we process incremental git blame output. Two things are important to understand:
 *   - Commit info blocks always start with hash/line-info and end with filename
 *   - What it contains can change with future git versions
 *
 * @see https://github.com/git/git/blob/9d530dc/Documentation/git-blame.txt#L198
 *
 * @param {string} dataChunk `--incremental` git blame output (whole lines)
 * @param {string | undefined} currentUserEmail "<mail>" of the current user, if known
 * @param {import("./FileAttachedCommit.js").CommitRegistry} registry previously encountered commits
 * @param {{ current?: FileAttachedCommit }} [state] Ichor: carries the open block across chunks
 * @returns {Generator<import("./LineAttachedCommit.js").LineAttachedCommit>}
 */
export function* processChunk(dataChunk, currentUserEmail, registry, state = {}) {
	for (const [key, value] of splitChunk(dataChunk)) {
		if (Commit.IsHash(key) && Commit.IsCoverage(value)) {
			state.current = FileAttachedCommit.Create(registry, key, value);
		}

		if (!state.current?.setByKey(key, value, currentUserEmail)) {
			continue;
		}

		yield* state.current.toLineAttachedCommits();
	}
}

/** Ichor: feed `git blame --incremental` output in any number of pieces. */
export class StreamParser {
	/** @param {string} [currentUserEmail] "<mail>" */
	constructor(currentUserEmail) {
		this.currentUserEmail = currentUserEmail;
		/** @type {import("./FileAttachedCommit.js").CommitRegistry} */
		this.registry = Object.create(null);
		this.state = {};
		this.rest = "";
	}

	/**
	 * @param {string} chunk
	 * @returns {import("./LineAttachedCommit.js").LineAttachedCommit[]}
	 */
	push(chunk) {
		const text = this.rest + chunk;
		const end = text.lastIndexOf("\n") + 1;
		this.rest = text.slice(end);
		return [...processChunk(text.slice(0, end), this.currentUserEmail, this.registry, this.state)];
	}

	/** Parses whatever is left (output that did not end in a newline). */
	end() {
		const rest = this.rest;
		this.rest = "";
		return rest ? [...processChunk(rest + "\n", this.currentUserEmail, this.registry, this.state)] : [];
	}
}
