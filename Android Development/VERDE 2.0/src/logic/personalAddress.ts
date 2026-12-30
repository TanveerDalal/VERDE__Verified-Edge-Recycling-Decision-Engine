// The person's address in Account > Personal information. It stays on the phone (VERDE has no sign-in) and nothing
// sends it anywhere. The postcode is tidied to the usual UK form and checked softly: a wrong-looking postcode still
// saves, it just gets a note.

export const ADDRESS_TEXT = {
  line1Hint: 'House number and street',
  line2Hint: 'Flat, building or area',
  townHint: 'e.g. Cambridge',
  countyHint: 'Not added',
  postcodeHint: 'e.g. CB1 1AA',
  postcodeBad: "That doesn't look like a UK postcode. Check it and try again.",
  privacy: 'Your address is kept on this phone only. Verde does not send it anywhere.',
  clear: 'Clear address',
  clearConfirm: 'Tap again to clear the address',
} as const;

export interface AddressFields {
  line1: string;
  line2: string;
  town: string;
  county: string;
  postcode: string;
}

/** "cb11aa" or " CB1  1aa " becomes "CB1 1AA". Anything too short to split is just tidied and capitalised. */
export function formatPostcode(raw: string): string {
  const compact = String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (compact.length < 5) return compact;
  return `${compact.slice(0, -3)} ${compact.slice(-3)}`;
}

/** The usual UK shapes (A9 9AA, A99 9AA, AA9 9AA, AA99 9AA, A9A 9AA, AA9A 9AA) and the special GIR 0AA. */
export function isUkPostcode(raw: string): boolean {
  const pc = formatPostcode(raw);
  return pc === 'GIR 0AA' || /^[A-Z]{1,2}\d[A-Z\d]? \d[A-Z]{2}$/.test(pc);
}

export function hasAddress(a: AddressFields): boolean {
  return [a.line1, a.line2, a.town, a.county, a.postcode].some((v) => v.trim() !== '');
}
