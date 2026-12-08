/**
 * A motorcycle's plate number, checked the way the server checks it
 * (PATCH /logistics/me): 3 to 15 letters, numbers, spaces or dashes, starting
 * with a letter or a number. Stored in capitals with single spaces.
 */

export function normalizePlate(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, ' ');
}

/** What is wrong with the plate, in the rider's words, or null when it is fine. */
export function plateProblem(value: string): string | null {
  const plate = normalizePlate(value);
  if (!plate) return 'Enter your plate number.';
  if (/[^A-Z0-9 -]/.test(plate)) return 'Use only letters, numbers, spaces and dashes.';
  if (plate.length < 3 || plate.length > 15) return 'A plate number is 3 to 15 characters.';
  if (!/^[A-Z0-9]/.test(plate)) return 'Start with a letter or a number.';
  return null;
}
