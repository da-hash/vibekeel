# Myths and outdated advice - never recommend these

Each was true once, is half-true, or was never true. If a client or another tool suggests one, explain why not.

| Myth | Reality | Source |
|---|---|---|
| "Add FAQPage schema to get FAQ rich results" | FAQ rich results stopped for all sites in May 2026; docs removed June 2026. Existing markup is harmless | https://developers.google.com/search/updates |
| "Add HowTo schema" | HowTo rich results deprecated in 2023. Also retired: course info, estimated salary, learning video, special announcement, vehicle listing, practice problem | https://developers.google.com/search/blog/2023/08/howto-faq-changes |
| "You need special schema / llms.txt / markdown / chunking for AI Overviews" | Google: no special files, markup or formatting needed; normal SEO best practice applies | https://developers.google.com/search/docs/fundamentals/ai-optimization-guide |
| "llms.txt boosts AI rankings or citations" | A proposal (2024); no major engine has confirmed using it; a large study found almost all llms.txt files get no requests. Fine for developer docs, zero weight otherwise | https://llmstxt.org · https://ahrefs.com/blog/llmstxt-study/ |
| "Block Google-Extended to stay out of AI Overviews" | Google-Extended only governs Gemini training/grounding; it doesn't affect Search or AI Overviews | https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers |
| "Block GPTBot to leave ChatGPT" | GPTBot is training only; ChatGPT search uses OAI-SearchBot, controlled separately | https://developers.openai.com/api/docs/bots |
| Keyword density targets / stuffing | Not a ranking concept; stuffing also reduced visibility in generative engines in the GEO study | https://arxiv.org/abs/2311.09735 |
| Meta keywords tag | Ignored by Google for ranking for many years | Google Search Central |
| "First Input Delay (FID)" | Retired; replaced by INP | https://web.dev/articles/vitals |
| "Titles must be 50-60 characters, descriptions 150-160" | No fixed limits; long titles may be truncated or rewritten. Put key words first | Google Search Central |
| "There's an ideal word count" | Google: there's no ideal page length | https://developers.google.com/search/docs/fundamentals/creating-helpful-content |
| "E-E-A-T is a ranking factor" | It's a framework used by human quality raters, not a direct signal | Google Search quality rater guidelines |
| "AI-written content is penalised" | Google targets scaled, unhelpful content regardless of how it's made | Google spam policies |
| "Answers must be exactly 40-60 words" | Practitioner heuristic; no study measured an optimum | - |
| Vendor statistics without date and sample | AI-search source shares change monthly. Quote only with source, date and sample, or not at all | - |
| "A third-party tool can show you Google's AI ranking factors" | "No third-party tool has access to our internal ranking or AI systems" - Google | https://developers.google.com/search/docs/fundamentals/ai-optimization-guide |
