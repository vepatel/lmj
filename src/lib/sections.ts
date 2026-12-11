export const SECTIONS = {
  start: { label: 'Start', href: '/#start' },
  money: { label: 'Money', href: '/#money' },
  rights: { label: 'Rights', href: '/#rights' },
  people: { label: 'People and situations', href: '/#people' },
  help: { label: 'Help', href: '/#help' },
  about: { label: 'About this site', href: '/#about' },
} as const;

export type SectionKey = keyof typeof SECTIONS;
