export const SECTIONS = [
  { id: 'details', icon: '🏷️', title: 'Tournament details', help: 'Name, description, venue, time control, start date and visibility' },
  { id: 'format', icon: '📏', title: 'Draw and score rules', help: 'Format, number of rounds, points and how round 1 is paired' },
  { id: 'standings', icon: '📊', title: 'Standings', help: 'Which tie-breaks rank players with equal points, and in what order' },
  { id: 'registration', icon: '🖋️', title: 'Registration', help: 'Sign-ups, late entry and check-in' },
  { id: 'public', icon: '📢', title: 'Public features', help: 'What visitors can see on the public pages' },
  { id: 'landing', icon: '🎨', title: 'Landing page', help: 'Your own banner, text, images and buttons for the public page' },
  { id: 'homepage', icon: '🏠', title: 'Public homepage', help: 'Headline, announcement, prizes and contact' },
  { id: 'notifications', icon: '📧', title: 'Notifications', help: 'Automatic emails to players (off by default)' },
  { id: 'danger', icon: '🚨', title: 'Delete tournament', help: 'Remove this tournament and everything in it' },
] as const;

export type SectionId = (typeof SECTIONS)[number]['id'];
