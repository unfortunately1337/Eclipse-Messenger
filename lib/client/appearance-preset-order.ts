/** Keep the complementary accent beside Standard without changing saved preset IDs. */
export function appearancePresetOrder<T extends { id: string }>(presets: readonly T[], light: boolean): T[] {
  const result = [...presets];
  if (!light) return result;
  const green = result.findIndex(preset => preset.id === "emerald");
  const purple = result.findIndex(preset => preset.id === "violet");
  if (green >= 0 && purple >= 0) [result[green], result[purple]] = [result[purple], result[green]];
  return result;
}
