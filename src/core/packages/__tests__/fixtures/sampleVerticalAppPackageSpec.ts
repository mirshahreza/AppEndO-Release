/** Minimal vertical-app spec for registry tests (no committed product metadata). */
export function buildSampleVerticalAppPackageSpec(): { id: string; version: string } {
  return { id: 'sample-vertical', version: '1.0.0' };
}