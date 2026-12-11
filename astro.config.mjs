import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import { unified } from '@astrojs/markdown-remark';
import remarkRefs from './src/lib/remark-refs.ts';

export default defineConfig({
  site: 'https://lostmyjob.uk',
  trailingSlash: 'always',
  build: {
    format: 'directory',
    // All CSS goes inline, so a content page is one request.
    inlineStylesheets: 'always',
  },
  // remark-refs numbers the citations in each MDX page. MDX inherits this processor.
  markdown: { processor: unified({ remarkPlugins: [remarkRefs], syntaxHighlight: false }) },
  integrations: [mdx()],
  vite: {
    // Scripts stay in hashed files so the Content-Security-Policy can be script-src 'self'.
    build: { assetsInlineLimit: 0 },
  },
  devToolbar: { enabled: false },
});
