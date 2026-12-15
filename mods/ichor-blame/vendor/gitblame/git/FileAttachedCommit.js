// Ported from vscode-gitblame src/git/FileAttachedCommit.ts
// (MIT, Copyright (c) 2015 Wade Anderson; see ./../LICENSE).
// Source: github.com/Sertion/vscode-gitblame, version 14.0.0 (commit a787912).
// Changes: TypeScript types turned into JSDoc; private `#lines` and
// `#hasFilename` fields became plain `_lines` and `_hasFilename`; the private
// constructor is a normal one (use FileAttachedCommit.Create as before).

import { Commit } from "./Commit.js";
import { Line } from "./Line.js";
import { LineAttachedCommit } from "./LineAttachedCommit.js";

/** @typedef {Record<string, Commit>} CommitRegistry */

class Lines {
	/** @param {string} coverage "source result length" */
	constructor(coverage) {
		const parts = coverage.split(" ");
		this.source = Number.parseInt(parts[0], 10);
		this.result = Number.parseInt(parts[1], 10);
		this.length = Number.parseInt(parts[2], 10);
	}
}

export class FileAttachedCommit {
	/**
	 * @param {CommitRegistry} registry
	 * @param {string} hash
	 * @param {string} coverage
	 */
	static Create(registry, hash, coverage) {
		registry[hash] ??= new Commit(hash);
		return new FileAttachedCommit(registry[hash], new Lines(coverage));
	}

	/**
	 * @param {Commit} commit
	 * @param {Lines} lines
	 */
	constructor(commit, lines) {
		this.filename = "";
		this.commit = commit;
		this._lines = lines;
		this._hasFilename = false;
	}

	/**
	 * @param {string} key
	 * @param {string} value
	 * @param {string} [currentUserEmail]
	 * @returns {boolean}
	 */
	setByKey(key, value, currentUserEmail) {
		if (key === "filename") {
			this.filename = value;
			this._hasFilename = true;
			return true;
		}

		return this.commit.setByKey(key, value, currentUserEmail);
	}

	/** @returns {Generator<LineAttachedCommit>} */
	*toLineAttachedCommits() {
		if (!this._hasFilename) return;

		for (let i = 0; i < this._lines.length; i++) {
			yield new LineAttachedCommit(
				this,
				new Line(this._lines.source + i, this._lines.result + i),
			);
		}
	}
}
