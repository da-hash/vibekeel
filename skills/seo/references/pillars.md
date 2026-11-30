# The modern search cluster: checkable items

Tags: **[G]** engine-documented · **[R]** research / large dataset (mostly correlational) · **[P]** practitioner belief.
Sources at the end. Mark each item Pass / Fail / Unknown / N/A with evidence.

## SEO - be found and understood

**Technical**
- [G] Public pages return 200, render their main content in the initial HTML (SSR/SSG/prerender), and use real `<a href>` links with path URLs (no `#/` routes).
- [G] robots.txt doesn't block pages you want found, or the CSS/JS they need.
- [G] No `noindex` in the initial HTML of pages you want indexed (Google may skip rendering a page that starts as noindex). No `noindex` left in production config.
- [G] One canonical per page, absolute, the same in raw HTML and after JavaScript; parameters and duplicates canonicalise to one URL.
- [G] Missing pages return a real 404 (SPAs: route to a URL that returns 404, or add `noindex`).
- [G] XML sitemap with canonical URLs, listed in robots.txt and submitted in Search Console and Bing Webmaster Tools.
- [G] hreflang for multi-language sites, reciprocal, each page referencing itself, plus `x-default`.
- [G] HTTPS everywhere, no mixed content; mobile-friendly viewport.
- [G] Core Web Vitals within "good": LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 (see `/vibekeel:perf-check`).
- [G] IndexNow (Bing, Yandex and others) for fast submission of changed URLs.

**On-page**
- [G] Unique, descriptive `<title>` per page (no fixed length; key words first, since long titles get cut or rewritten).
- [G] Meta description per important page (may be used as the snippet).
- [G] Clear headings that describe sections; one main topic per page; descriptive link text; images with alt text and meaningful file names.
- [G] Semantic HTML that separates main content from navigation and boilerplate.

**Topical authority and entities**
- [G] Content that demonstrates first-hand experience and expertise, with clear authorship where it matters.
- [P] Pillar + supporting pages on a topic, linked both ways; consistent naming of the brand and key entities.
- [P] Organization / Person schema with `sameAs` to official profiles to connect entities.

**Off-page**
- [G] Links are earned by useful content; link schemes violate spam policies.
- [R] Brand mentions correlate with visibility, including in AI answers (correlation, not proven cause).

## AEO - be the answer (snippets, questions, voice)

- [G] Organise content with clear headings and sections people can scan.
- [G] Snippet controls (`nosnippet`, `data-nosnippet`, `max-snippet`) decide what can be quoted, in results *and* AI features.
- [P] Answer the main question directly near the top, then expand.
- [P] Question-style subheadings for questions people actually ask; tables for comparisons; numbered lists for steps.
- [P] Short self-contained answer paragraphs. No study has measured an "ideal" length; Google says there's no ideal page length.
- FAQ and HowTo rich results no longer appear (see myths). Write the Q&A for readers, not for rich results.

## GEO - be cited by generative engines

- [R] In the GEO study (KDD 2024), adding quotations, statistics, source citations and fluent writing raised a page's share
  of the AI answer most; keyword stuffing lowered it. Gains were large for lower-ranked sources and **negative for the
  top-ranked source**, and varied by engine - use as direction, not a formula.
- [G] Original, non-commodity information (data, experience, analysis) that others can't copy; don't mass-produce variants.
- [R] AI Overview citations increasingly come from outside the organic top 10 (≈ 38% in the top 10 in an early-2026
  study vs 76% in mid-2025); YouTube is a large source. Ranking alone isn't enough; clear, quotable answers matter.
- [P] Genuine presence where the audience asks (communities, reviews, video) - volatile, engines change sources often.
- Crawlability for AI bots: content in raw HTML; search/citation crawlers allowed (see ai-crawlers.md).

## AIO - AI Overviews, AI Mode, assistants

- [G] Eligibility = indexed + snippet-eligible. No special schema, files, markdown or "chunking" required.
- [G] Opt-out = snippet controls or the Search Console generative-AI setting, not Google-Extended.
- [G] Product and local visibility in AI answers: Merchant Center feeds and Business Profile.
- [G] Measure with Search Console's generative-AI performance report and Bing Webmaster Tools AI Performance
  (impressions/citations, not clicks) - see measurement.md.

## SXO - search experience (does the visit succeed?)

- [G] People-first content; the page satisfies the intent behind the query without making people hunt.
- [G] Good page experience: fast, stable, mobile, no intrusive interstitials, clear main content.
- [P] One primary intent per URL; avoid several pages competing for the same query (cannibalisation).
- [P] Clear next step on every landing page (CTA matching the intent); measure conversion by landing page.
- [P] Engagement is not a documented direct ranking signal - improve it because it helps users and conversions.

## Sources

- Google JavaScript SEO basics: https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics
- Google AI features and your website: https://developers.google.com/search/docs/appearance/ai-features
- Google optimising for AI search: https://developers.google.com/search/docs/fundamentals/ai-optimization-guide
- Helpful, people-first content: https://developers.google.com/search/docs/fundamentals/creating-helpful-content
- Search updates log (check dates here): https://developers.google.com/search/updates
- IndexNow: https://www.indexnow.org
- GEO paper (Aggarwal et al., KDD 2024): https://arxiv.org/abs/2311.09735
- Ahrefs AI Overview citations studies: https://ahrefs.com/blog/ai-overview-citations-top-10 · https://ahrefs.com/blog/search-rankings-ai-citations
