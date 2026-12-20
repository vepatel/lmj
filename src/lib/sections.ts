export const SECTIONS = {
  start: { label: 'Start', href: '/#start', more: 'Start here' },
  money: { label: 'Money', href: '/#money', more: 'More on money' },
  rights: { label: 'Rights', href: '/#rights', more: 'More on your rights' },
  people: { label: 'People and situations', href: '/#people', more: 'More for your situation' },
  help: { label: 'Help', href: '/#help', more: 'More help' },
  about: { label: 'About this site', href: '/#about', more: '' },
} as const;

export type SectionKey = keyof typeof SECTIONS;
