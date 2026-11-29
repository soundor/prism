import { llms } from 'fumadocs-core/source';

import { source } from './source';

const docsLlms = llms(source, {
  // Only the site-wide bundle and per-page Markdown are prerendered.
  section: () => false,
  renderUrl: ({ url }) => new URL(url, 'https://prism.soundor.dev').href,
  renderPage: async (page) =>
    `# ${page.data.title} (${page.url})\n\n${await page.data.getText('processed')}`,
});

export async function serveLlms({ request }: { request: Request }) {
  // TanStack Start adds a trailing slash to prerender requests.
  const pathname = new URL(request.url).pathname.replace(/\/$/, '');
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const path = pathname.startsWith(`${base}/`) ? pathname.slice(base.length) : pathname;
  return (await docsLlms.serve(path)) ?? new Response(null, { status: 404 });
}
