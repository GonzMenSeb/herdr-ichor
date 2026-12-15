// Ported from vscode-gitblame src/git/LineAttachedCommit.ts
// (MIT, Copyright (c) 2015 Wade Anderson; see ./../LICENSE).
// Source: github.com/Sertion/vscode-gitblame, version 14.0.0 (commit a787912).
// Changes: TypeScript types turned into JSDoc; otherwise unchanged.

export class LineAttachedCommit {
	/**
	 * @param {{ commit: import("./Commit.js").Commit, filename: string }} attached
	 * @param {import("./Line.js").Line} line
	 */
	constructor({ commit, filename }, line) {
		this.commit = commit;
		this.filename = filename;
		this.line = line;
	}
}
