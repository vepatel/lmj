// Build-time loader for the data files. Runs in Node only.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import type { Fact, Source } from './facts-core.ts';
import { pickFact } from './facts-core.ts';

// Builds, tests and scripts all run from the project root.
const root = join(process.cwd(), '/');

function load<T>(name: string): T {
  return parse(readFileSync(root + 'data/' + name, 'utf8')) as T;
}

export const facts: Fact[] = load<Fact[]>('facts.yaml');
export const sources: Source[] = load<Source[]>('sources.yaml');
export const changelog = load<{ date: string; title: string; body: string; sources: string[] }[]>('changelog.yaml');

export const sourceById = new Map(sources.map((s) => [s.id, s]));

export function getFact(key: string, onDate?: string): Fact {
  const f = pickFact(facts, key, onDate);
  if (!f) throw new Error(`Unknown fact "${key}"${onDate ? ' on ' + onDate : ''}`);
  return f;
}

export function getSource(id: string): Source {
  const s = sourceById.get(id);
  if (!s) throw new Error(`Unknown source "${id}"`);
  return s;
}

/** Draft mode shows unverified facts with a marker. The real build refuses them. */
export const DRAFT: boolean = (import.meta as any).env?.DEV === true || (import.meta as any).env?.MODE === 'draft';

/** Facts safe to ship to the browser: verified ones, plus unverified ones in draft mode. */
export function publishableFacts(): Fact[] {
  return facts.filter((f) => f.status === 'verified' || DRAFT);
}

export const SITE = 'https://lostmyjob.uk';
export const REPO = 'https://github.com/vepatel/lmj';
