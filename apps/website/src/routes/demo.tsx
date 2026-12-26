import { createFileRoute } from '@tanstack/react-router';
import { HomeLayout } from 'fumadocs-ui/layouts/home';

import { layoutOptions } from '../layout-options';
import { pageMeta } from '../page-meta';

export const Route = createFileRoute('/demo')({
  head: () => ({
    meta: pageMeta(
      '/demo',
      'Demo | Soundor Prism',
      'Soundor Prism, playable in your browser: shape dynamic bands, audition presets, and play instruments, test signals or your own audio.',
    ),
  }),
  component: Demo,
});

/** The web build, as large as the window allows below the site's header. */
function Demo() {
  return (
    <HomeLayout {...layoutOptions} links={[{ text: 'Docs', url: '/docs' }, ...layoutOptions.links]}>
      <main className="flex h-[calc(100dvh-3.5rem)] min-h-96 flex-col">
        <iframe
          src={`${import.meta.env.BASE_URL}embed/index.html`}
          title="Soundor Prism, playable in the browser"
          allow="autoplay; microphone"
          className="block w-full flex-1 border-t bg-black"
        />
      </main>
    </HomeLayout>
  );
}
