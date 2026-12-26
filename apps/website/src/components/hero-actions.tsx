import { Link } from '@tanstack/react-router';
import { buttonVariants } from 'fumadocs-ui/components/ui/button';
import { BookOpen, Download, Play } from 'lucide-react';

import { platforms, released, version } from '../release';
import { useVisitorPlatform } from './visitor-platform';

const secondary = buttonVariants({ variant: 'outline', className: 'gap-2 px-4 py-3 sm:px-5' });

/** The demo tracks the editor on this site. The VST3 links point to the last release. */
export function HeroActions() {
  const visitor = useVisitorPlatform();
  const platform = released && platforms.find((entry) => entry.id === visitor);

  return (
    <div className="mt-7 flex flex-col items-center gap-3">
      <div className="flex flex-wrap justify-center gap-2 sm:gap-3">
        <Link
          className={buttonVariants({ variant: 'primary', className: 'gap-2 px-4 py-3 sm:px-5' })}
          to="/demo/"
        >
          <Play aria-hidden className="size-4" /> Try in browser
        </Link>
        {platform ? (
          <a className={secondary} href={platform.url}>
            <Download aria-hidden className="size-4" />
            Download for {platform.name}
          </a>
        ) : (
          <Link className={secondary} to="/docs/$/" params={{ _splat: '' }}>
            <BookOpen aria-hidden className="size-4" /> Read the docs
          </Link>
        )}
      </div>
      <p className="text-sm text-balance text-fd-muted-foreground">
        {visitor === 'macos'
          ? 'No macOS build yet. '
          : version === '0.2.1' && 'Preview new features in the demo. '}
        <a
          className="inline-block underline underline-offset-2 hover:text-fd-foreground"
          href="#download"
        >
          {platform ? `All VST3 ${version} downloads` : 'Linux and Windows downloads'}
        </a>
      </p>
    </div>
  );
}
