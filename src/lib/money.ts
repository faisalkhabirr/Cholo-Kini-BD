export function formatBdt(minor: number): string {
  const amount = minor / 100;
  return `৳${amount.toLocaleString("en-BD", {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPriceRange(minMinor: number, maxMinor: number): string {
  return minMinor === maxMinor
    ? formatBdt(minMinor)
    : `${formatBdt(minMinor)} – ${formatBdt(maxMinor)}`;
}
