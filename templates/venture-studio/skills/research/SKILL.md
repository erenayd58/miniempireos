---
name: research
description: Researches a market, competitor, customer or technology question with sources and verification. Use when the owner asks for a topic to be researched.
argument-hint: "[question]"
---

Research question: $ARGUMENTS

1. Write down which decision the question serves and split it into two to five answerable sub-questions.
2. If one specialist is enough, start only one: `market-research-analyst` for market and competitors, `customer-discovery-specialist` for behavior and needs, `software-architect` or `ai-engineer` for technology.
3. Record findings with `research add`, including the source and confidence level. Verify every number that affects the decision with two independent sources.
4. Check the three most critical claims against their sources yourself. Send back for revision any that do not hold up.
5. Save the report as `research/<topic>.md` with `research add --kind report --path`. Give the owner the answer, the confidence level and what remains unknown.
