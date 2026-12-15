// Ported from vscode-gitblame src/string-stuff/text-decorator.ts
// (MIT, Copyright (c) 2015 Wade Anderson; see ./../LICENSE).
// Source: github.com/Sertion/vscode-gitblame, version 14.0.0 (commit a787912).
// Changes: TypeScript types turned into JSDoc. PropertyStore (VS Code
// settings) is gone: the current-user alias and the message formats are
// arguments. Intl.DateTimeFormat("sv-SE") is replaced by a hand-made
// YYYY-MM-DD (QuickJS has no Intl). toStatusBarTextView/toInlineTextView
// became one toTextView(format, commit, options). The ${token,param|modifier}
// template parser (parse, createTokenReplaceGroup, modify, sanitizeToken,
// parseTokens) is the original's.

import { between } from "../ago.js";

/** @typedef {((value?: string) => string) | string} InfoTokenFunction */
/** @typedef {Record<string, InfoTokenFunction | undefined>} InfoTokens */

/** @param {number} n */
const pad = (n) => String(n).padStart(2, "0");

/** sv-SE short date: YYYY-MM-DD, in local time. @param {Date} date */
export function isoDate(date) {
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * @param {import("../git/Commit.js").CommitLike} commit
 * @param {{ currentUserAlias?: string, now?: Date }} [options]
 * @returns {InfoTokens}
 */
export function normalizeCommitInfoTokens({ author, committer, hash, summary }, options = {}) {
	const now = options.now ?? new Date();
	/** @param {import("../git/CommitAuthor.js").CommitAuthorLike} who */
	const toIso = ({ date }) => isoDate(date);

	const ago = between(now, author.date);
	const cAgo = between(now, committer.date);
	/**
	 * @param {string} target
	 * @param {string} fallbackLength
	 */
	const shortness = (target, fallbackLength) => (length = "") => {
		return target.slice(0, Number.parseInt(length || fallbackLength, 10));
	};
	const currentUserAlias = options.currentUserAlias;

	return {
		"author.mail": author.mail,
		"author.name": author.isCurrentUser && currentUserAlias ? currentUserAlias : author.name,
		"author.timestamp": author.timestamp,
		"author.tz": author.tz,
		"author.date": toIso(author),
		"committer.mail": committer.mail,
		"committer.name": committer.isCurrentUser && currentUserAlias ? currentUserAlias : committer.name,
		"committer.timestamp": committer.timestamp,
		"committer.tz": committer.tz,
		"committer.date": toIso(committer),
		"commit.hash": shortness(hash, "64"),
		"commit.hash_short": shortness(hash, "7"),
		"commit.summary": shortness(summary, "65536"),
		"time.ago": ago,
		"time.c_ago": cAgo,
	};
}

const MODE = { OUT: 0, IN: 1, START: 2 };

/**
 * @param {string} target
 * @param {number} index
 * @param {number} endIndex
 */
function createIndexOrEnd(target, index, endIndex) {
	return (/** @type {string} */ char) => {
		const indexOfChar = target.indexOf(char, index);
		if (indexOfChar === -1 || indexOfChar > endIndex) {
			return endIndex;
		}

		return indexOfChar;
	};
}

/**
 * @param {string} target
 * @param {number} endIndex
 */
function createSubSectionOrEmpty(target, endIndex) {
	return (/** @type {number} */ startIndex, /** @type {number} */ lastIndex) => {
		if (lastIndex === startIndex || endIndex === startIndex) {
			return "";
		}

		return target.substring(startIndex + 1, lastIndex);
	};
}

/** @typedef {[InfoTokenFunction, string?, string?]} TokenReplaceGroup */

/**
 * @param {InfoTokens} infoTokens
 * @param {string} target
 * @param {number} index
 * @returns {TokenReplaceGroup}
 */
function createTokenReplaceGroup(infoTokens, target, index) {
	const endIndex = target.indexOf("}", index);
	const indexOrEnd = createIndexOrEnd(target, index, endIndex);
	const subSectionOrEmpty = createSubSectionOrEmpty(target, endIndex);

	const parameterIndex = indexOrEnd(",");
	const modifierIndex = indexOrEnd("|");
	const functionName = target.substring(index, Math.min(parameterIndex, modifierIndex));

	return [
		infoTokens[functionName] ?? functionName,
		subSectionOrEmpty(modifierIndex, endIndex),
		subSectionOrEmpty(parameterIndex, modifierIndex),
	];
}

/**
 * @param {string} target
 * @param {InfoTokens} infoTokens
 * @returns {Generator<TokenReplaceGroup>}
 */
function* parse(target, infoTokens) {
	let lastSplit = 0;
	let startIndex = 0;
	let mode = MODE.OUT;

	for (let index = 0; index < target.length; index++) {
		if (mode === MODE.OUT && target[index] === "$") {
			mode = MODE.START;
		} else if (mode === MODE.START && target[index] === "{") {
			mode = MODE.IN;
			startIndex = index - 1;
			yield [target.slice(lastSplit, startIndex)];
			lastSplit = startIndex;
		} else if (mode === MODE.START) {
			mode = MODE.OUT;
		} else if (mode === MODE.IN) {
			mode = MODE.OUT;
			const endIndex = target.indexOf("}", index);
			if (endIndex === -1) {
				break;
			}

			yield createTokenReplaceGroup(infoTokens, target, index);

			lastSplit = endIndex + 1;
		}
	}

	yield [target.slice(lastSplit)];
}

/**
 * @param {string} value
 * @param {string} [modifier]
 */
function modify(value, modifier = "") {
	if (modifier === "u") {
		return value.toUpperCase();
	}
	if (modifier === "l") {
		return value.toLowerCase();
	}
	if (modifier) {
		return `${value}|${modifier}`;
	}

	return value;
}

/** @param {string} token */
function sanitizeToken(token) {
	return token.replaceAll("‮", "");
}

/**
 * Fills a template such as "${author.name}, ${time.ago} • ${commit.summary,40}".
 * @param {string} target
 * @param {InfoTokens} infoTokens
 * @returns {string}
 */
export function parseTokens(target, infoTokens) {
	let out = "";

	for (const [funcStr, mod, param] of parse(target, infoTokens)) {
		if (typeof funcStr === "string") {
			out += modify(funcStr, mod);
		} else {
			out += modify(funcStr(param), mod);
		}
	}

	return sanitizeToken(out);
}

/**
 * The original's toStatusBarTextView / toInlineTextView, with the format given.
 * @param {string} format
 * @param {import("../git/Commit.js").CommitLike} commit
 * @param {{ currentUserAlias?: string, now?: Date }} [options]
 */
export function toTextView(format, commit, options) {
	return parseTokens(format, normalizeCommitInfoTokens(commit, options));
}
