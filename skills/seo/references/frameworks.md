# Framework SEO setup (check these in the code)

Goal for every public page: unique title and description, canonical, Open Graph, JSON-LD in the **server-rendered**
HTML, a real 404 status for missing pages, and a generated sitemap and robots.txt.

| Framework | Metadata | Sitemap / robots | Watch out for |
|---|---|---|---|
| **Next.js (app router)** | `export const metadata` / `generateMetadata` per route; `metadataBase` and a `title.template` in the root layout | `app/sitemap.ts`, `app/robots.ts` | Pages inheriting the layout's default title/description; `alternates.languages` doesn't add a self-referencing hreflang - add it; JSON-LD via a `<script type="application/ld+json">` in a server component |
| **Next.js (pages router)** | `next/head` per page | `next-sitemap` or a route | `noindex` left in `_app`/`_document` |
| **Nuxt** | `useSeoMeta` / `useHead`, `@nuxtjs/seo` | `@nuxtjs/sitemap`, `@nuxtjs/robots` | `ssr: false` makes public pages client-rendered |
| **Astro** | `<head>` in layouts with props per page | `@astrojs/sitemap`; `public/robots.txt` | Client-only islands holding the main content |
| **SvelteKit** | `<svelte:head>` per route | `+server.ts` routes for sitemap/robots | `export const ssr = false` on public routes |
| **Remix / React Router 7** | `meta` export per route | resource routes | Missing `links` canonical |
| **TanStack Start** | `head()` in route options | server routes | Routes marked client-only |
| **Vite / CRA SPA** | react-helmet-async (only works for JS-running crawlers) | static files in `public/` | Everything is client-rendered: prerender public routes (vite-plugin-ssg, react-snap) or move marketing pages to an SSR/SSG framework |
| **Angular** | `Meta` and `Title` services | static files or SSR routes | Without `@angular/ssr`, pages are client-rendered |
| **PHP / server templates** | a shared head partial with per-page variables | generate `sitemap.xml` from the database; `robots.txt` at the web root | One hard-coded title for every page; missing canonical with query strings |
| **WordPress** | an SEO plugin (Yoast / Rank Math) configured, not just installed | plugin-generated | "Discourage search engines" left ticked after launch |

Checks that apply everywhere:
- `curl -s <url> | grep -i '<title\|canonical\|robots\|ld+json'` shows the right values **without** JavaScript.
- Visiting a missing URL returns HTTP 404 (`curl -I`), not a 200 page that says "not found".
- Staging is blocked (auth or `noindex`), and that block can't leak into production (an env-based switch, checked in the launch gate).
- Redirects: old URLs 301 to new ones; no redirect chains; one host (`www` or apex) and HTTPS only.
