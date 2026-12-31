import { createRouter } from '@tanstack/react-router';

import { NotFound } from './components/not-found';
import { routeTree } from './routeTree.gen';

export function getRouter() {
  // Pages serves 404.html at the missing URL. Hydrate its /404/ route
  // without redirecting or running a loader for the missing page.
  const missingPath =
    import.meta.env.PROD && !import.meta.env.SSR && document.querySelector('[data-not-found]')
      ? window.location.pathname.slice(import.meta.env.BASE_URL.length - 1)
      : undefined;
  return createRouter({
    rewrite: {
      input: ({ url }) => {
        if (url.pathname === missingPath) {
          url.pathname = '/404/';
          return url;
        }
      },
    },
    routeTree,
    defaultNotFoundComponent: NotFound,
    basepath: import.meta.env.BASE_URL,
    trailingSlash: 'always',
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
