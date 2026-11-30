# The 27-point launch security checklist

Each item: what to check, where to look (search hints, adapt to the stack), what good looks like.
Search hints are starting points; always read the code they lead to.

## Access

**01 Authentication.** Every route that reads or changes private data requires a logged-in user, checked on
the server. Look: route/middleware definitions (`app.use`, `router.`, `@login_required`, `[Authorize]`,
`before_action`, Next.js `middleware.ts`, API route handlers). List routes without the auth guard and
decide if each is meant to be public. Also check **authorization**: can user A fetch user B's record by
changing an ID (`findById(req.params.id)` with no owner check)? Good: deny by default, ownership checked
in the query (`where: { id, userId }`). Supabase/Firebase: row-level security / security rules enabled.

**09 Lock admin routes.** Admin pages and APIs check a role on the server, not just hide the link. Look:
`/admin`, `isAdmin`, `role`, dashboard routes, internal tools, `/debug`, `/metrics`. Good: role check in
middleware on every admin route; no admin action reachable by a normal user.

**17 Expiring reset links.** Password reset and magic-link tokens are random (crypto RNG, ≥ 128 bits),
single-use, expire in ≤ 1 hour, and are stored hashed. Look: `reset`, `forgot`, `token`, `magic`,
`Math.random` near tokens. Good: `crypto.randomBytes(32)`, `expiresAt`, deleted after use, same response
whether the email exists or not.

**05 Hash passwords.** Passwords are hashed with bcrypt, scrypt or Argon2 (not MD5/SHA-1/SHA-256, not
encrypted, never plain). Look: `password`, `bcrypt`, `argon2`, `createHash`, `md5`, `sha1`. Good: library
hash with a work factor; comparison with the library's verify function. N/A if an auth provider stores them.

## Secrets

**02 Hide API keys.** No secret keys in source code or in the frontend bundle. Run `scan-secrets.js`.
Also look for secrets sent to the browser: `NEXT_PUBLIC_`, `VITE_`, `REACT_APP_`, `PUBLIC_` variables that
hold secret keys, and keys inlined in client code. Good: secret keys only on the server; the browser gets
only publishable keys.

**11 Env variables.** Config comes from the environment; `.env` is git-ignored; `.env.example` lists the
names with empty values; the app fails fast with a clear message when a required variable is missing.
Look: `.gitignore`, `.env.example`, config loader.

**23 Exposed files.** Nothing sensitive is publicly served or committed: `.env`, `.git/`, backups
(`*.sql`, `*.bak`, `*.zip`), source maps in production, `node_modules`, logs, uploaded files with
executable types. Look: static file config (`express.static`, `public/`, Nginx `root`), build config for
`sourcemap`, committed files (`git ls-files | grep -Ei '\.(sql|bak|zip|log|pem|key)$|\.env'`).

**24 Scan Git history.** `scan-secrets.js --history` finds nothing. Secrets removed from the latest code
are still in old commits.

**25 Revoke leaked keys.** Any key found (in code or history) has been rotated at the provider. Only the
person can confirm this: list each key type and where it was found, and mark Fail until they confirm.

## Data

**03 Lock the database.** The database is not reachable from the internet; the app uses a least-privilege
user (not root/superuser); the connection uses TLS when remote; backups exist. Look: connection strings,
`docker-compose.yml` port mappings (`5432:5432` on a public host), security-group/IaC rules, Supabase RLS,
Firebase rules (`allow read, write: if true` is a Fail).

**10 Parameterized queries.** No query is built by joining strings with user input. Look: template strings
or `+` inside `query(`, `execute(`, `raw(`, `$queryRawUnsafe`, `knex.raw`, `cursor.execute(f"`,
`.where("... #{`, NoSQL `$where`, and objects from `req.body` passed straight into Mongo filters. Good:
placeholders (`$1`, `?`, named params) or ORM methods.

**06 Server-side validation.** Every input from the client (body, query, params, headers, files) is
validated on the server for type, length, format and allowed values; client-side checks are only for UX.
Look: request handlers using `req.body.x` directly; presence of zod/joi/yup/class-validator/pydantic/
DRF serializers/strong params. Watch for mass assignment (`update(req.body)` letting users set `role` or
`isAdmin`).

**19 Verify prices.** Amounts charged are computed on the server from the server's own catalogue, never
taken from the client; payment webhooks verify signatures and are idempotent. Look: checkout/order code,
`price`, `amount`, `total` from `req.body`, Stripe `webhooks.constructEvent`. Good: client sends item IDs
and quantities only; quantities are positive integers; coupons validated server-side.

**18 Upload limits.** Uploads have a size limit, an allow-list of types checked by content (not just the
extension), random server-side file names, storage outside the web root or in object storage, and no
execution. Look: `multer`, `formidable`, `busboy`, `UploadFile`, `request.files`, body-size limits
(`express.json({ limit })`, `client_max_body_size`).

## Browser

**07 Block XSS.** User content is escaped on output. Look: `dangerouslySetInnerHTML`, `innerHTML`,
`v-html`, `{@html}`, `|safe`, `html_safe`, `raw(`, `document.write`, Markdown rendered without a sanitizer.
Good: framework auto-escaping; DOMPurify (or equivalent) where HTML is truly needed; a CSP (item 14).

**16 CSRF protection.** State-changing requests authenticated by cookies are protected: SameSite cookies
plus CSRF tokens or an origin/custom-header check. Look: cookie session setup, `csurf`/`csrf`, Django
`CsrfViewMiddleware`, Rails `protect_from_forgery`, GET routes that change data. N/A for pure bearer-token
APIs with no cookies.

**15 Secure cookies.** Session/auth cookies have `HttpOnly`, `Secure`, `SameSite=Lax` or `Strict`, a sane
lifetime, and are rotated on login. Look: `cookie(`, `set_cookie`, `session(` config,
`SESSION_COOKIE_SECURE`. Tokens are not stored in `localStorage` when a cookie would do.

**13 Restrict CORS.** CORS allows only the app's own origins, never `*` together with credentials, and
never reflects any origin. Look: `cors(`, `Access-Control-Allow-Origin`, `origin: true`, `CORS_ALLOW_ALL`.

**14 Security headers.** `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options:
nosniff`, `Referrer-Policy`, frame protection (`frame-ancestors` or `X-Frame-Options`), `X-Powered-By`
removed. Look: `helmet`, framework security middleware, `next.config.js` headers, Nginx/CDN config.

**04 Enforce HTTPS.** All traffic is HTTPS; HTTP redirects to HTTPS; HSTS is set; no mixed content; no
`http://` API URLs in production config. Look: hosting config, redirects, `SECURE_SSL_REDIRECT`,
`force_ssl`, hard-coded `http://` URLs.

## Operations

**12 Rate limiting.** Login, signup, password reset, OTP, and expensive or paid endpoints (AI calls, email,
SMS) are rate-limited per IP and per account; accounts lock or slow down after repeated failures. Look:
`express-rate-limit`, `rate_limit`, `throttle`, API gateway/CDN rules.

**08 Log suspicious activity.** Failed logins, permission denials, password changes, admin actions and
validation failures are logged with user/IP/time, without logging passwords, tokens or full card data.
Look: logger setup and calls in auth code; `console.log(req.body)` or token logging is a Fail.

**20 Debug mode off.** Production runs without debug: `DEBUG=False`, `NODE_ENV=production`, no stack traces
or SQL errors returned to users, no debug toolbars or test routes, generic error responses. Look:
settings files, error handlers that send `err.stack`, `app.debug`, `display_errors`.

**21 Update dependencies.** The dependency audit shows no known High/Critical vulnerabilities in
production dependencies, lockfiles are committed, and there is a way to keep it current (Dependabot,
Renovate). Report the audit counts.

**22 Remove unused packages.** No unused dependencies (each one is attack surface); dev tools aren't in
production dependencies. Use depcheck/equivalent and confirm by searching for imports.

## Wrap-up

**26 Full security review.** You've done it: all items above have a status with evidence.

**27 Test + report.** The project's tests pass (run them); the scanners ran; the report is written. Note
missing security tests worth adding (auth required on private routes, IDOR check, rate limit on login).
