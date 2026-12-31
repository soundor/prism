import { globSync } from 'node:fs';

import tailwindcss from '@tailwindcss/vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import react from '@vitejs/plugin-react';
import { getSlugs } from 'fumadocs-core/source';
import { fumadocsMdx } from 'fumadocs-mdx/vite';
import { defineConfig } from 'vite';

import { analytics } from './scripts/analytics.ts';
import { notices } from './scripts/notices.ts';

export default defineConfig({
  base: process.env.PRISM_SITE_BASE || '/',
  plugins: [
    analytics(),
    notices(),
    fumadocsMdx(),
    tailwindcss(),
    tanstackStart({
      pages: [
        // GitHub Pages serves this file for missing URLs.
        { path: '/404', prerender: { outputPath: '/404.html' } },
        { path: '/search-index.json' },
        { path: '/sitemap.xml' },
        { path: '/llms.txt' },
        { path: '/llms-full.txt' },
        ...globSync('**/*.{md,mdx}', { cwd: 'content/docs' }).map((file) => ({
          path: `${['', 'docs', ...getSlugs(file)].join('/')}.md`,
        })),
      ],
      prerender: {
        enabled: true,
        crawlLinks: true,
        failOnError: true,
        filter: ({ path }) => !path.startsWith('/licenses/'),
      },
    }),
    react(),
  ],
});
