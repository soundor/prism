import { createFileRoute } from '@tanstack/react-router';
import { HomeLayout } from 'fumadocs-ui/layouts/home';

import { factoryPresets } from '../../../plugin/factory-presets';
import { Downloads } from '../components/downloads';
import { DynamicEQ } from '../components/dynamic-eq';
import { Gallery } from '../components/gallery';
import { HeroActions } from '../components/hero-actions';
import { HeroCurve } from '../components/hero-curve';
import {
  Bands,
  Docs,
  Graph,
  Listening,
  MorePlugins,
  Questions,
  TryIt,
} from '../components/home-sections';
import { SiteFooter } from '../components/site-footer';
import { layoutOptions } from '../layout-options';
import { released, version } from '../release';

export const Route = createFileRoute('/')({
  head: () => ({
    meta: [
      { title: 'Soundor Prism | Free 24-band dynamic parametric EQ' },
      {
        name: 'description',
        content:
          'Try Soundor Prism in your browser. Shape up to 24 bands with dynamic EQ, audition presets and hear your edits with Delta listening. Download the VST3 for Linux or Windows.',
      },
    ],
  }),
  component: Home,
});

function Home() {
  return (
    <HomeLayout {...layoutOptions} links={[{ text: 'Docs', url: '/docs' }, ...layoutOptions.links]}>
      <main className="relative isolate w-full overflow-hidden">
        <div className="relative">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[760px] [background-image:linear-gradient(to_right,var(--color-fd-border)_1px,transparent_1px),linear-gradient(to_bottom,var(--color-fd-border)_1px,transparent_1px)] [background-size:48px_48px] opacity-60 [mask-image:radial-gradient(ellipse_60%_55%_at_50%_0%,black,transparent)]"
          />
          <HeroCurve />
          <HeroCurve right />
          <section
            aria-labelledby="hero-heading"
            className="mx-auto flex max-w-2xl flex-col items-center px-4 py-10 text-center sm:pt-16 sm:pb-12"
          >
            <h1
              id="hero-heading"
              className="text-[clamp(2.5rem,12vw,3rem)] leading-none font-semibold tracking-[-0.055em] sm:text-7xl"
            >
              Soundor Prism
            </h1>
            <p className="mt-4 max-w-xl text-lg text-balance text-fd-muted-foreground sm:text-xl">
              A free 24-band dynamic EQ with a live spectrum analyzer, Delta listening and{' '}
              {factoryPresets.length} factory presets.
            </p>
            <HeroActions />
          </section>
        </div>
        {/* Screenshots of the demo, the ones either side peeking in from the edges. */}
        <section id="play" aria-label="Prism in action" className="pb-16 sm:pb-24">
          <Gallery />
        </section>
        <div className="mx-auto max-w-6xl px-6">
          <div className="mx-auto max-w-[960px]">
            <DynamicEQ />
            <Listening />
            <TryIt />
          </div>
          <section
            id="download"
            aria-labelledby="download-heading"
            className="mx-auto max-w-3xl scroll-mt-20 pb-16 text-center sm:pb-24"
          >
            <h2 id="download-heading" className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Download Soundor Prism{released && ` ${version}`}
            </h2>
            <p className="mt-2 mb-8 text-fd-muted-foreground">
              VST3 for 64-bit Linux and Windows.{' '}
              {version === '0.2.1' &&
                'Dynamic EQ, Delta listening, Auto Gain and the new preset browser are available in the web demo ahead of the next VST3 release.'}
            </p>
            <Downloads centered />
          </section>
          <div className="mx-auto max-w-[960px]">
            <Bands />
            <Graph />
            <Questions />
            <Docs />
            <MorePlugins />
          </div>
        </div>
      </main>
      <SiteFooter />
    </HomeLayout>
  );
}
