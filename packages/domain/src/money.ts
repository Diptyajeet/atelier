/**
 * Money is always a whole number of paise. Percentages are basis points
 * (1800 = 18%). This file holds the only rounding rule in the project.
 */
export type Paise = number;

export function assertPaise(value: number): Paise {
  if (!Number.isSafeInteger(value)) throw new RangeError(`Not a whole number of paise: ${value}`);
  return value;
}

export const rupees = (whole: number): Paise => assertPaise(whole * 100);

/** Half away from zero, in integer arithmetic so no decimal ever appears. */
export function divideRounded(numerator: number, denominator: number): number {
  if (denominator <= 0) throw new RangeError("Denominator must be positive");
  const n = BigInt(assertPaise(numerator));
  const d = BigInt(denominator);
  const abs = n < 0n ? -n : n;
  const rounded = (abs * 2n + d) / (d * 2n);
  return Number(n < 0n ? -rounded : rounded);
}

export function percentOf(amount: Paise, basisPoints: number): Paise {
  const product = BigInt(assertPaise(amount)) * BigInt(basisPoints);
  if (product > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("Amount too large");
  return divideRounded(Number(product), 10_000);
}

/**
 * Splits an amount across weights so the shares add up exactly. Leftover paise
 * go to the largest remainders, then to the earliest share.
 */
export function allocate(amount: Paise, weights: readonly number[]): Paise[] {
  assertPaise(amount);
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return weights.map((_, i) => (i === 0 ? amount : 0));
  const parts = weights.map((w, index) => {
    const product = BigInt(amount) * BigInt(w);
    return {
      index,
      share: Number(product / BigInt(total)),
      remainder: Number(product % BigInt(total)),
    };
  });
  let left = amount - parts.reduce((sum, p) => sum + p.share, 0);
  for (const part of [...parts].sort((a, b) => b.remainder - a.remainder || a.index - b.index)) {
    if (left <= 0) break;
    part.share += 1;
    left -= 1;
  }
  return parts.map((p) => p.share);
}

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatPaise(amount: Paise): string {
  return inr.format(assertPaise(amount) / 100);
}
