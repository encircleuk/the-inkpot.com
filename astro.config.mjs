// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
// Static output, built to ./dist and served by a Cloudflare Worker with
// static assets (see wrangler.jsonc). Deploys on push to main via Workers Builds.
export default defineConfig({
  site: 'https://the-inkpot.com',
  build: { format: 'directory' },
});
