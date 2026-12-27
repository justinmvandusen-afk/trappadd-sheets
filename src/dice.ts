/**
 * Rolls expressions like "1d20 + value", "2d6+3", "d8 - 1", "4d6". The word "value" is replaced
 * by the row's own number. Returns null if the text isn't a roll.
 */
export interface RollResult { total: number; detail: string }

export function roll(expr: string, value = 0): RollResult | null {
  const src = expr.toLowerCase().replace(/\s+/g, "");
  if (!src) return null;
  const tokens = src.match(/[+-]?[^+-]+/g);
  if (!tokens) return null;
  let total = 0;
  const parts: string[] = [];
  for (const tok of tokens) {
    const sign = tok.startsWith("-") ? -1 : 1;
    const body = tok.replace(/^[+-]/, "");
    const d = body.match(/^(\d*)d(\d+)$/);
    if (d) {
      const n = Math.min(parseInt(d[1] || "1", 10), 100);
      const sides = parseInt(d[2], 10);
      if (!sides) return null;
      const rolls = Array.from({ length: n }, () => 1 + Math.floor(Math.random() * sides));
      const sum = rolls.reduce((a, b) => a + b, 0);
      total += sign * sum;
      parts.push(`${sign < 0 ? "− " : parts.length ? "+ " : ""}${n}d${sides} [${rolls.join(", ")}]`);
    } else if (body === "value" || body === "val") {
      total += sign * value;
      parts.push(`${sign < 0 ? "− " : parts.length ? "+ " : ""}${value}`);
    } else if (/^\d+$/.test(body)) {
      total += sign * parseInt(body, 10);
      parts.push(`${sign < 0 ? "− " : parts.length ? "+ " : ""}${body}`);
    } else {
      return null;
    }
  }
  return { total, detail: parts.join(" ") };
}
