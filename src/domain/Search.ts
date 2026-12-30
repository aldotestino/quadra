// SPDX-License-Identifier: AGPL-3.0-only OR MIT
// The Raycast extension runs this file, and is under the MIT license.

import type { Category } from "./Payslip.ts";

// Looking for a line. The Raycast extension has it too, so this file only imports types.

/** Without capitals, accents or extra spaces, so that "CONTRIBUTI  INPS" is "Contributi
 * Inps" and "indennita'" is found by "indennità". */
export const folded = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’'`]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** What a line is found by. */
interface Named {
  readonly label: string;
  readonly category: Category;
  readonly codes: ReadonlyArray<string>;
}

/** The lines that have every word of the text: in their name, at the start of a code, or
 * in what their kind is called (`names`). Without a text, all of them. */
export const search = <Line extends Named>(
  lines: ReadonlyArray<Line>,
  text: string,
  names: Partial<Record<Category, string>> = {},
): ReadonlyArray<Line> => {
  const words = folded(text).split(" ").filter(Boolean);
  if (words.length === 0) return lines;
  return lines.filter(({ category, codes, label }) => {
    const where = folded(`${label} ${names[category] ?? ""}`);
    return words.every(
      (word) => where.includes(word) || codes.some((code) => folded(code).startsWith(word)),
    );
  });
};
