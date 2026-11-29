import { createFileRoute } from '@tanstack/react-router';

import { serveLlms } from '../llms';

export const Route = createFileRoute('/llms-full.txt')({
  server: { handlers: { GET: serveLlms } },
});
