// Ported from vscode-gitblame src/git/Line.ts
// (MIT, Copyright (c) 2015 Wade Anderson; see ./../LICENSE).
// Source: github.com/Sertion/vscode-gitblame, version 14.0.0 (commit a787912).
// Changes: TypeScript types turned into JSDoc; otherwise unchanged.

export class Line {
	/**
	 * @param {number} source 1-based line number in the commit that last touched it
	 * @param {number} result 1-based line number in the blamed file
	 */
	constructor(source, result) {
		this.source = source;
		this.result = result;
	}
}
