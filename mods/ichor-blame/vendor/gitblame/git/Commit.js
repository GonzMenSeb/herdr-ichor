// Ported from vscode-gitblame src/git/Commit.ts
// (MIT, Copyright (c) 2015 Wade Anderson; see ./../LICENSE).
// Source: github.com/Sertion/vscode-gitblame, version 14.0.0 (commit a787912).
// Changes: TypeScript types turned into JSDoc; the private `#isUncommitted`
// field became `_uncommitted` (plain field, same behaviour); `previous` and
// `boundary` keys are kept on the commit (the original ignored them) so the
// blame view can tell a root commit apart.

import { CommitAuthor } from "./CommitAuthor.js";

/**
 * @typedef {object} CommitLike
 * @property {string} hash
 * @property {import("./CommitAuthor.js").CommitAuthorLike} author
 * @property {import("./CommitAuthor.js").CommitAuthorLike} committer
 * @property {string} summary
 */

const COVERAGE_REGEX = /^\d+ \d+ \d+$/;

export class Commit {
	/** @param {string} hash */
	static IsHash(hash) {
		const length = hash.length;
		return (length === 40 || length === 64) && /^[a-z0-9]+$/.test(hash);
	}

	/** Source, result, and length: "12 14 3". @param {string} coverage */
	static IsCoverage(coverage) {
		return COVERAGE_REGEX.test(coverage);
	}

	/** @param {string} hash */
	constructor(hash) {
		this.author = new CommitAuthor();
		this.committer = new CommitAuthor();
		this.summary = "";
		this.hash = hash;
		/** Ichor: "previous <hash> <file>" when git reports one, else "". */
		this.previous = "";
		/** Ichor: true for a boundary (root or range-limited) commit. */
		this.boundary = false;
		this._uncommitted = true;
		this.updateHashStatus(hash);
	}

	/**
	 * @param {string} key
	 * @param {string} value
	 * @param {string} [currentUserEmail]
	 * @returns {boolean}
	 */
	setByKey(key, value, currentUserEmail) {
		if (key === "summary") {
			this.summary = value;
			return true;
		}
		if (Commit.IsHash(key)) {
			this.hash = key;
			this.updateHashStatus(key);
			return true;
		}
		if (key.startsWith("author")) {
			this.author.setByKey(key, value, currentUserEmail);
			return true;
		}
		if (key.startsWith("committer")) {
			this.committer.setByKey(key, value, currentUserEmail);
			return true;
		}
		// Ichor: two keys the original skipped.
		if (key === "previous") {
			this.previous = value;
			return true;
		}
		if (key === "boundary") {
			this.boundary = true;
			return true;
		}

		return false;
	}

	isCommitted() {
		return !this._uncommitted;
	}

	/** @param {string} hash */
	updateHashStatus(hash) {
		const length = hash.length;
		this._uncommitted = (length === 40 || length === 64) && /^0+$/.test(hash);
	}
}
