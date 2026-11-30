# Credits

vibekeel's code and text are original: nothing was copied from the projects below. They shaped its ideas, and
they deserve the credit. If you like vibekeel, go star them.

## Agent workflows and skills

| Project | What vibekeel learned from it |
|---|---|
| [GitHub Spec Kit](https://github.com/github/spec-kit) (MIT) | Complexity tracking (every extra moving part justifies itself), clarification markers for open questions |
| [Kiro](https://kiro.dev) and the EARS notation (Alistair Mavin et al.) | Acceptance criteria written as `WHEN … THE SYSTEM SHALL …` so they turn straight into tests |
| [BMAD Method](https://github.com/bmad-code-org/BMAD-METHOD) | Phased planning → architecture → stories, and role separation |
| [Superpowers](https://github.com/obra/superpowers) (MIT) | Approval gates, systematic debugging, verification before claiming completion |
| [Trail of Bits skills](https://github.com/trailofbits/skills) | Refutation passes, variant analysis, mutation testing to prove tests can fail |
| [Anthropic Claude Code plugins](https://github.com/anthropics/claude-plugins-official) and [claude-code-security-review](https://github.com/anthropics/claude-code-security-review) | The validation pass that filters false positives, the plugin and hook formats |
| [Everything Claude Code](https://github.com/affaan-m/ECC) | Showed how much people want a complete kit, and what to leave out to keep one fast and small |
| [claude-seo](https://github.com/AgriciDaniel/claude-seo) (MIT) and [marketingskills](https://github.com/coreyhaines31/marketingskills) (MIT) | Coverage of modern SEO and AI-search work, which vibekeel narrowed to evidence-tagged advice |

## Security and testing

- [OWASP](https://owasp.org): Top 10 (2025), API Security Top 10 (2023), Top 10 for LLM Applications (2025), ASVS and the Web Security Testing Guide
- [ProjectDiscovery nuclei-templates](https://github.com/projectdiscovery/nuclei-templates), [OWASP ZAP](https://www.zaproxy.org) and the wider open-source security tooling the pentest skill drives
- Defensive pentest agent research that informed the scope-first design: [Shannon](https://github.com/KeygraphHQ/shannon), [Strix](https://github.com/usestrix/strix), [CAI](https://github.com/aliasrobotics/cai), [PentestGPT](https://github.com/GreyDGL/PentestGPT)
- [Mercari production readiness checklist](https://github.com/mercari/production-readiness-checklist), Google's SRE books and engineering practices

## Design, performance and search

- [System Design Primer](https://github.com/donnemartin/system-design-primer), and Martin Fowler's [expand/contract (parallel change)](https://martinfowler.com/bliki/ParallelChange.html) and [feature toggles](https://martinfowler.com/articles/feature-toggles.html)
- [web.dev Core Web Vitals](https://web.dev/articles/vitals), [Lighthouse CI](https://github.com/GoogleChrome/lighthouse-ci), [k6](https://k6.io)
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) and [axe-core](https://github.com/dequelabs/axe-core)
- [Google Search Central](https://developers.google.com/search), [Bing Webmaster guidelines](https://www.bing.com/webmasters), and the crawler documentation from OpenAI, Anthropic, Perplexity and Apple
- *GEO: Generative Engine Optimization*, Aggarwal et al., KDD 2024: [arXiv:2311.09735](https://arxiv.org/abs/2311.09735)

Missing someone whose idea vibekeel uses? Open an issue or a pull request and we'll add them.
