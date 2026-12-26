import { createRootRoute, HeadContent, Outlet, Scripts } from '@tanstack/react-router';
import { RootProvider } from 'fumadocs-ui/provider/tanstack';

import { Analytics } from '../components/analytics';
import { SearchDialog } from '../components/search-dialog';

import styles from '../styles.css?url';

import { pageUrl } from '../page-url';

const base = import.meta.env.BASE_URL;

export const Route = createRootRoute({
  head: ({ matches }) => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Soundor Prism: a 24-band dynamic equalizer' },
      {
        name: 'description',
        content:
          'Soundor Prism is a free 24-band dynamic EQ for Linux and Windows. Try it in your browser, then download the VST3.',
      },
      { property: 'og:site_name', content: 'Soundor Prism' },
      { property: 'og:type', content: 'website' },
      { property: 'og:title', content: 'Soundor Prism' },
      {
        property: 'og:image',
        content: `${import.meta.env.VITE_PRISM_SITE_ORIGIN ?? ''}${base}social-preview.png`,
      },
      { name: 'twitter:card', content: 'summary_large_image' },
    ],
    links: [
      ...matches
        .slice(1)
        .slice(-1)
        .flatMap((page) =>
          page.status === 'success' ? [{ rel: 'canonical', href: pageUrl(page.pathname) }] : [],
        ),
      { rel: 'sitemap', type: 'application/xml', href: `${base}sitemap.xml` },
      { rel: 'stylesheet', href: styles },
      { rel: 'icon', href: `${base}icon.svg`, type: 'image/svg+xml' },
      { rel: 'icon', href: `${base}favicon.ico`, sizes: '48x48' },
      { rel: 'apple-touch-icon', href: `${base}apple-touch-icon.png` },
    ],
  }),
  component: Root,
});

function Root() {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        <Analytics />
      </head>
      <body>
        <RootProvider search={{ SearchDialog }}>
          <Outlet />
        </RootProvider>
        <Scripts />
      </body>
    </html>
  );
}
