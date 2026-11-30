# AI crawlers and robots.txt

Decide per **purpose**, not per company: being cited in AI search answers and being used for model training are
controlled by different user agents. Re-check vendor pages before advising; names and behaviour change.

| Purpose | User-agent | Recommended default | Notes |
|---|---|---|---|
| Google Search, AI Overviews, AI Mode | `Googlebot` | Allow | Opt out of AI features with `nosnippet`/`max-snippet` or the Search Console generative-AI setting, not robots.txt |
| Gemini training / grounding | `Google-Extended` | Owner's choice | A control token, not a crawler. **No effect** on Google Search or AI Overviews |
| Bing, Copilot (and engines using Bing) | `Bingbot` | Allow | |
| ChatGPT search results and citations | `OAI-SearchBot` | Allow | Changes take about a day to apply |
| OpenAI model training | `GPTBot` | Owner's choice | Independent of OAI-SearchBot: blocking it doesn't remove you from ChatGPT search |
| ChatGPT fetch on a user's request | `ChatGPT-User` | Allow | OpenAI says robots.txt may not apply to user-initiated fetches |
| Claude search results and citations | `Claude-SearchBot` | Allow | |
| Claude fetch on a user's request | `Claude-User` | Allow | |
| Anthropic model training | `ClaudeBot` | Owner's choice | |
| Perplexity search results and citations | `PerplexityBot` | Allow | Perplexity says it isn't used for training |
| Perplexity fetch on a user's request | `Perplexity-User` | Allow | Generally ignores robots.txt (user-initiated) |
| Apple search (Siri, Spotlight) | `Applebot` | Allow | |
| Apple model training | `Applebot-Extended` | Owner's choice | Token, doesn't crawl |
| Common Crawl (used by many model trainers) | `CCBot` | Owner's choice | |
| Meta AI training / user fetches | `meta-externalagent` / `meta-externalfetcher` | Owner's choice / Allow | Unverified against Meta's own docs - check |
| ByteDance | `Bytespider` | Owner's choice | Reported to ignore robots.txt - use the CDN/WAF if blocking matters |

## Template: allow search and citations, opt out of training

```
User-agent: *
Allow: /
Disallow: /admin/
Disallow: /api/

# Training opt-outs (remove any you're happy to allow).
# A named group REPLACES the * rules for that bot, so repeat path rules inside it if needed.
User-agent: GPTBot
User-agent: ClaudeBot
User-agent: Google-Extended
User-agent: Applebot-Extended
User-agent: CCBot
User-agent: meta-externalagent
User-agent: Bytespider
Disallow: /

Sitemap: https://example.com/sitemap.xml
```

## Gotchas

- robots.txt is a request, not access control: user-triggered fetchers may ignore it. Protect private content with auth.
- CDN/WAF bot protection (e.g. "bot fight" modes) can block search/citation crawlers regardless of robots.txt - check
  the dashboard and server logs for 403s to these user agents.
- Blocking a crawler doesn't remove content already collected; it affects future crawling.

## Vendor documentation

- OpenAI: https://developers.openai.com/api/docs/bots
- Anthropic: https://support.claude.com/en/articles/8896518
- Perplexity: https://docs.perplexity.ai/guides/bots
- Apple: https://support.apple.com/en-us/119829
- Google crawlers and tokens: https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers
