/** Fixed name list so "after Aaron's" comments always point at a real fake RA. */
export const FIRST_NAMES = [
  'Aaron', 'Maya', 'Jordan', 'Priya', 'Marcus', 'Sofia', 'Ethan', 'Leah', 'Diego', 'Hannah',
  'Omar', 'Chloe', 'Isaiah', 'Grace', 'Mateo', 'Zoe', 'Caleb', 'Nadia', 'Tyler', 'Ava',
  'Kofi', 'Emma', 'Ravi', 'Lily', 'Noel', 'Iris', 'Felix', 'Jade', 'Hugo', 'Mina',
  'Owen', 'Tara', 'Luis', 'Esme', 'Jonah', 'Ruby', 'Amir', 'Nora', 'Wes', 'Elena',
] as const;

export const LAST_NAMES = [
  'Adams', 'Brooks', 'Chen', 'Diaz', 'Ellis', 'Foster', 'Garcia', 'Hughes', 'Ibrahim', 'Jensen',
  'Kim', 'Lopez', 'Moore', 'Nguyen', 'Okafor', 'Patel', 'Quinn', 'Reyes', 'Singh', 'Turner',
] as const;

export function simName(i: number): { first: string; last: string } {
  const first = FIRST_NAMES[i % FIRST_NAMES.length]!;
  const round = Math.floor(i / FIRST_NAMES.length);
  return { first: round ? `${first}${round + 1}` : first, last: LAST_NAMES[i % LAST_NAMES.length]! };
}
