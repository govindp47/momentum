export function formatMultiplier(bps: number) {
  return `${(bps / 10_000).toLocaleString(undefined, { maximumFractionDigits: 4 })}×`;
}
