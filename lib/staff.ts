export interface StaffGroup {
  title: string;
  people: { name: string; role: string }[];
}

/** One person per line as "Name - Role"; a line ending with ":" starts a group. */
export function parseStaff(text: string | undefined): StaffGroup[] {
  const groups: StaffGroup[] = [];
  for (const line of (text ?? '').split('\n').map((l) => l.trim()).filter(Boolean)) {
    if (line.endsWith(':')) {
      groups.push({ title: line.slice(0, -1).trim(), people: [] });
      continue;
    }
    if (groups.length === 0) groups.push({ title: '', people: [] });
    const [name, ...role] = line.split(' - ');
    groups[groups.length - 1].people.push({ name: name.trim(), role: role.join(' - ').trim() });
  }
  return groups.filter((g) => g.people.length > 0);
}
