// Ported from vscode-gitblame src/ago.ts
// (MIT, Copyright (c) 2015 Wade Anderson; see ./LICENSE).
// Source: github.com/Sertion/vscode-gitblame, version 14.0.0 (commit a787912).
// Changes: no VS Code language lookup and no top-level await. Herdr's QuickJS
// has no Intl, so English phrases are built by hand ("3 days ago",
// "1 month ago") when Intl.RelativeTimeFormat is missing; where it exists it
// is used with English, as before. The unit table and the rounding
// rule are the original's. Added `short()` for narrow gutters ("3d", "2mo").

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const YEAR = 365.25 * DAY;
const MONTH = YEAR / 12;

/** @type {[string, number][]} */
const timeUnits = [
	["year", YEAR],
	["month", MONTH],
	["day", DAY],
	["hour", HOUR],
	["minute", MINUTE],
];

/** @type {{ format(value: number, unit: string): string } | null} */
let RelativeTime = null;
try {
	const intl = /** @type {any} */ (globalThis).Intl;
	if (intl?.RelativeTimeFormat) RelativeTime = new intl.RelativeTimeFormat("en");
} catch {
	RelativeTime = null;
}

/**
 * What RelativeTimeFormat("en").format(value, unit) says for a negative value.
 * @param {number} value negative
 * @param {string} unit
 */
function formatEnglish(value, unit) {
	const n = Math.abs(value);
	return `${n} ${unit}${n === 1 ? "" : "s"} ago`;
}

/**
 * @param {Date} now
 * @param {Date} compare
 * @returns {string}
 */
export function between(now, compare) {
	const diff = now.valueOf() - compare.valueOf();

	for (const [unit, scale] of timeUnits) {
		if (diff > scale) {
			const value = -1 * Math.round(diff / scale);
			return RelativeTime ? RelativeTime.format(value, unit) : formatEnglish(value, unit);
		}
	}

	return "right now";
}

const SHORT = { year: "y", month: "mo", day: "d", hour: "h", minute: "m" };

/**
 * Ichor: the same rule, spelled for a narrow column ("3d", "11mo", "now").
 * @param {Date} now
 * @param {Date} compare
 */
export function short(now, compare) {
	const diff = now.valueOf() - compare.valueOf();
	for (const [unit, scale] of timeUnits) {
		if (diff > scale) return `${Math.round(diff / scale)}${SHORT[/** @type {keyof SHORT} */ (unit)]}`;
	}
	return "now";
}
