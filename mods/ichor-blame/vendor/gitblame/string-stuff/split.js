// Ported from vscode-gitblame src/string-stuff/split.ts
// (MIT, Copyright (c) 2015 Wade Anderson; see ./../LICENSE).
// Source: github.com/Sertion/vscode-gitblame, version 14.0.0 (commit a787912).
// Changes: works on a JavaScript string instead of a Node Buffer (Herdr's
// exec hands back decoded text); the async generator with its 5 ms
// scheduler.yield() and the Logger call are gone, so splitChunk is a plain
// synchronous generator; a trailing "\r" is dropped from each line.
// `split()` is unchanged.

/**
 * @param {string} target
 * @param {string} [char]
 * @returns {[string, string]}
 */
export function split(target, char = " ") {
	const index = target.indexOf(char[0]);

	if (index === -1) {
		return [target, ""];
	}

	return [target.slice(0, index), target.slice(index + 1).trim()];
}

/**
 * @param {string} target
 * @param {number} fromIndex
 * @param {number} toIndex
 * @returns {[string, string]}
 */
function splitString(target, fromIndex, toIndex) {
	if (toIndex > fromIndex && target.charCodeAt(toIndex - 1) === 13) toIndex--;
	const index = target.indexOf(" ", fromIndex);

	if (index === -1 || index >= toIndex) {
		return [target.slice(fromIndex, toIndex), ""];
	}

	return [target.slice(fromIndex, index), target.slice(index + 1, toIndex)];
}

/**
 * Splits complete lines of `chunk` into [key, value] at the first space.
 * Like the original, text after the last newline is not yielded: callers that
 * feed partial chunks keep it for the next one (see stream-parsing.js).
 *
 * @param {string} chunk
 * @returns {Generator<[string, string]>}
 */
export function* splitChunk(chunk) {
	let lastIndex = 0;
	while (lastIndex < chunk.length) {
		const nextIndex = chunk.indexOf("\n", lastIndex);

		if (nextIndex === -1) {
			return;
		}

		yield splitString(chunk, lastIndex, nextIndex);

		lastIndex = nextIndex + 1;
	}
}
