// Ported from vscode-gitblame src/git/CommitAuthor.ts
// (MIT, Copyright (c) 2015 Wade Anderson; see ./../LICENSE).
// Source: github.com/Sertion/vscode-gitblame, version 14.0.0 (commit a787912).
// Changes: TypeScript types turned into JSDoc; otherwise unchanged.

/**
 * @typedef {object} CommitAuthorLike
 * @property {string} name
 * @property {string} mail
 * @property {boolean} isCurrentUser
 * @property {string} timestamp
 * @property {Date} date
 * @property {string} tz
 */

export class CommitAuthor {
	constructor() {
		this.name = "";
		this.mail = "";
		this.isCurrentUser = false;
		this.timestamp = "";
		this.date = new Date();
		this.tz = "";
	}

	/**
	 * @param {string} key
	 * @param {string} value
	 * @param {string | undefined} currentUserEmail
	 */
	setByKey(key, value, currentUserEmail) {
		if (key === "author" || key === "committer") {
			this.name = value;
		} else if (key.endsWith("-time")) {
			this.timestamp = value;
			this.date.setTime(Number.parseInt(value, 10) * 1000);
		} else if (key.endsWith("-tz")) {
			this.tz = value;
		} else if (key.endsWith("-mail")) {
			this.mail = value;
			this.isCurrentUser = currentUserEmail === value;
		}
	}
}
