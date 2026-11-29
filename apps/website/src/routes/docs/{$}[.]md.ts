import { createFileRoute } from '@tanstack/react-router';

import { serveLlms } from '../../llms';

export const Route = createFileRoute('/docs/{$}.md')({
  server: { handlers: { GET: serveLlms } },
});
