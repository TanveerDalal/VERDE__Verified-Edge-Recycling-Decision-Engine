// "Good morning", "Good afternoon" or "Good evening" from the hour on the phone's clock (0 to 23).
// Morning is before 12:00, afternoon is 12:00 to 17:59, evening is from 18:00.

export function greeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}
