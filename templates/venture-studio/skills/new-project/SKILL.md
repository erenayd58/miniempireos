---
name: new-project
description: Starts a new project idea in Venture Studio. Use when the owner brings a new idea, project or venture.
argument-hint: "[idea]"
---

The owner's idea: $ARGUMENTS

1. Reduce the idea to a one-sentence problem, a target audience and an expected outcome. If an uncertainty would change the outcome entirely, ask the owner once, all at the same time; write the others down as assumptions.
2. Open an independent workspace with `node cli/studio.ts project create --name "..." --summary "..."`. From here on, all files stay under `projects/<project>/`.
3. Use relevant general lessons from `company/lessons.md` and the `lesson` records. Do not carry over private information from another project.
4. Create at most six tasks for the first phase. The goal is to refute or validate the idea by the cheapest route: evidence of the problem, existing solutions, who would pay and why, and the riskiest assumption. No software task is opened in this phase.
5. Start only the specialists needed, without exceeding the concurrent specialist limit in settings. For most ideas, `market-research-analyst`, `customer-discovery-specialist` and finally `devils-advocate` are enough.
6. Compare the results and write `projects/<project>/reports/initial-assessment.md`: what we know, what we assume, the strongest opposing view, and the recommendation (continue, change, stop).
7. Present the direction decision to the owner with `ask` and write a `handoff`.
