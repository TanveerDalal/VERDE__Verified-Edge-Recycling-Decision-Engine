/** Clean up what a person typed in the address box: "http://10.0.0.5:5000/" -> "10.0.0.5". */
export function cleanAddress(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '');
}