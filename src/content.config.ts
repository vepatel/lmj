import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const isoDate = z
  .union([z.string(), z.date()])
  .transform((v) => (typeof v === 'string' ? v : v.toISOString().slice(0, 10)))
  .refine((v) => /^\d{4}-\d{2}-\d{2}$/.test(v), 'Use YYYY-MM-DD');

const pages = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/pages' }),
  schema: z.object({
    title: z.string().min(1),
    nav: z.string().min(1),
    description: z.string().min(20).max(200),
    section: z.enum(['start', 'money', 'rights', 'people', 'help', 'about']),
    applies_to: z.array(z.enum(['england', 'wales', 'scotland', 'northern-ireland'])).min(1),
    last_checked: isoDate,
    review_by: isoDate,
    // Extra sources listed in References without an inline marker.
    sources: z.array(z.string()),
    owner_approved: z.boolean().optional(),
    // draft pages are left out of the real build. ready pages must use verified facts and sources only.
    status: z.enum(['ready', 'draft']),
    kind: z.enum(['content', 'info']).default('content'),
    order: z.number().default(50),
  }),
});

export const collections = { pages };
