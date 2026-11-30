# Default stacks by app type

Boring, proven, well documented, with managed services so a small team never runs servers. **If the person
already knows a stack, use that instead.** Generators change their flags: run each with `--help` first.

| App type | Default | Generator (run `--help` first) | Tests | Hosting |
|---|---|---|---|---|
| **Web app with accounts** (SaaS, marketplace, dashboard) | Next.js (App Router) + TypeScript, Postgres (Supabase or Neon), auth from Supabase Auth / Clerk / Auth.js, Stripe for payments | `npx create-next-app@latest <name>` (TypeScript, ESLint, App Router) | Vitest (unit) + Playwright (e2e) | Vercel, or Netlify / Fly |
| **Content / marketing site** | Astro + Markdown/MDX, no database | `npm create astro@latest <name>` | Playwright smoke test + link check | Netlify, Vercel or Cloudflare Pages |
| **API only** | TypeScript + Hono (or Fastify), Postgres; *or* Python + FastAPI if the team writes Python | `npm create hono@latest <name>` · `uv init <name>` then `uv add fastapi` | Vitest / pytest, plus HTTP tests against a test database | Fly, Railway or Render |
| **Mobile app** | Expo (React Native) + TypeScript, Supabase or Firebase backend | `npx create-expo-app@latest <name>` | Jest + React Native Testing Library; Maestro for e2e | EAS Build / app stores |
| **Internal tool / admin** | Same as web app; *or* Laravel + Filament (PHP) / Django admin (Python) if the team uses those | as above · `composer create-project laravel/laravel <name>` · `django-admin startproject <name>` | as above · Pest/PHPUnit · pytest | as above, or the company's host |
| **Shared PHP hosting only** (cPanel, no Node on the server) | Laravel if Composer is allowed, otherwise plain PHP 8.2+ with PDO prepared statements, one front controller and templates that escape by default | `composer create-project laravel/laravel <name>` | Pest/PHPUnit | the existing host; build assets locally |
| **Adds an AI feature** | Any of the above; the model is called **only from the backend** (Claude API / Agent SDK) | - | Tests with recorded model responses; evals for quality | as above; follow `/vibekeel:safe-ai-features` |

## Database, auth and payments defaults

- **Postgres** unless there's a strong reason. Use the provider's row-level security or a single data-access
  layer that always filters by the signed-in user.
- **Auth**: the provider's or framework's built-in flows (email + OAuth). Verification emails, password reset
  and rate limiting come with it. Never store passwords yourself.
- **Payments**: Stripe Checkout or Billing (hosted pages), with webhook signature verification and prices
  read from the server, never from the client.
- **Files**: the platform's object storage with signed URLs; validate type and size on the server.

## You don't need it yet

Microservices · Kubernetes · message queues · GraphQL · a separate frontend and backend repo · a custom
design system · multi-region · your own auth · caching layers. Each one must come with a measured reason
(users, data size, latency) before it's added. `/vibekeel:design` has the complexity-justification table.
