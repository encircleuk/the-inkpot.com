# the-inkpot.com

Website for **The Inkpot**, a permaculture organic farm in Scredington, Lincolnshire.
Built with Astro (static output) and served by a Cloudflare Worker with static
assets. Pushes to `main` auto-deploy via Cloudflare Workers Builds.

## Local development

```bash
npm install
npm run dev      # http://localhost:4321
npm run build    # builds to ./dist
npm run preview  # preview the build
```

## Structure

- `src/pages/` - the pages: Home, The Farm, Shop, Courses & Events, Visit, Contact, 404
- `src/layouts/Base.astro` - shared page shell (head, header, footer)
- `src/components/` - Header, Footer, SocialFeed
- `src/content/events/*.md` - open days, volunteer days and courses (one file each)
- `src/site.ts` - central details (address, email, phone, shop URL, socials). Edit here to change them everywhere.
- `src/styles/global.css` - the look and feel
- `public/` - static files copied as-is (favicon, `/admin` CMS, any `/uploads`)

## Editing content

Two ways:

1. **Directly in the repo** - add or edit a markdown file in `src/content/events/`.
   Each has `title`, `date` (YYYY-MM-DD), `kind` (Open Day / Course / Volunteering / Event),
   `summary`, and the details below the frontmatter.
2. **Through the CMS** - a Sveltia CMS editor is at `/admin`. It commits changes to the
   repo for you (which then auto-deploy).

## The social feed

The home page shows The Inkpot's live **Facebook** feed via Facebook's free Page Plugin
(`src/components/SocialFeed.astro`). To show **Facebook and Instagram** (@inkpotfarm)
together, create a free/low-cost "Social Feed" widget at Elfsight or EmbedSocial and paste
its embed snippet in place of the Facebook `<iframe>` in that component.

## The shop

Online orders go to the farm's existing **Open Food Network** shop
(`https://openfoodnetwork.org.uk/the-inkpot/shop`), linked from the Shop page, header and
footer. The site does not handle payments itself.

## Contact page

The Contact page lists email, phone, address and social links only. An enquiry
form can be added later, either with a simple hosted form service or a small
`/api/contact` endpoint in the Worker using Cloudflare Email Routing.

## Deployment (Cloudflare Workers Builds)

Connected repo deploys on every push to `main`. In the Cloudflare dashboard, under the
Worker's **Settings -> Build**, set:

- **Build command:** `npm run build`
- **Deploy command:** `npx wrangler deploy`
- **Production branch:** `main`

`wrangler.jsonc` serves `dist/` as static assets, with `/404.html` for unknown paths.
