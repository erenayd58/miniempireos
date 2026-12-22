---
name: build-mvp
description: Turns a validated idea into the smallest working product. Use for "let's build the MVP" or "develop a prototype".
argument-hint: "[project]"
---

Project: $ARGUMENTS

1. Audit the basis: which assumption are we building to test? If there is no answer, or it can be tested without writing code, tell the owner.
2. `product-manager` writes the single main flow, the out-of-scope items and the acceptance criteria in `product/mvp.md`.
3. `software-architect` prepares the simplest sufficient architecture and file ownership, and `product-designer` prepares the screens of the main flow. The two review each other's output.
4. Split the build into tasks with non-overlapping ownership. Code lives under `projects/<project>/app/`. The riskiest part is built first.
5. Review every delivery by running it. `qa-engineer` tries the main flow end to end; `security-reviewer` joins if there is user data.
6. When the criteria are met, write the run instructions, record the result to be measured with `experiment add`, and show it to the owner. Use `ask` for publishing and paid services.
