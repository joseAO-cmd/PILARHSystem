export function cents(value?: string | null): bigint {
  const [whole, decimal = ""] = (value ?? "0").split(".");
  return BigInt(whole) * 100n + BigInt(decimal.padEnd(2, "0"));
}

export function decimalAmount(value: bigint) {
  return `${value / 100n}.${String(value % 100n).padStart(2, "0")}`;
}
