# Measuring search and AI visibility honestly

No tool sees inside Google's or any AI engine's ranking. Measure outcomes you can observe.

## Classic search
- **Google Search Console**: verify the domain property; submit the sitemap; watch Performance (queries, pages, CTR,
  position), Page indexing (why pages aren't indexed), Core Web Vitals, and manual actions.
- **Bing Webmaster Tools**: verify (import from Search Console is quickest); submit the sitemap; enable IndexNow.

## AI search
- **Search Console generative-AI performance report** (rolled out globally in 2026): impressions in AI Overviews and AI
  Mode by page, country and device. Clicks from those features are still counted inside the normal Web totals.
- **Bing Webmaster Tools - AI Performance** (preview since February 2026): citations in Copilot and Bing AI summaries and
  the grounding queries behind them.
- **GA4 AI traffic**: a newer built-in "AI Assistant" channel undercounts. Add a custom channel group, placed *above*
  Referral, matching session source with the regex:
  ```
  chatgpt|openai|perplexity|claude\.ai|anthropic|gemini\.google|copilot\.microsoft|bing\.com/chat|you\.com|phind
  ```
  ChatGPT adds `utm_source=chatgpt.com` without a medium, so some visits land in "Unassigned" - include source-only rules.
- **Prompt panel** (manual, cheap, honest): 10-30 questions real customers ask. Run each 3-5 times per engine (answers
  vary), record "cited k of n" and which URL was cited. Repeat monthly. Track your brand and 2-3 competitors.

## Reporting
Monthly, one page: indexed pages and errors; clicks/impressions trend for the top pages and queries; AI impressions and
citations from the two webmaster reports; AI-referred sessions and their conversions in GA4; prompt panel k/n; what
changed on the site that month. Attribute changes cautiously - algorithms change too.
