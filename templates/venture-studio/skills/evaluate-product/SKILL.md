---
name: evaluate-product
description: Evaluates a working product or prototype against acceptance criteria, usability, quality and security. Use for "review the product" or "is it ready to ship".
argument-hint: "[product or folder]"
---

To evaluate: $ARGUMENTS

1. Extract the acceptance criteria from `projects/<project>/product/` and the task records. If there are none, `product-manager` writes them first.
2. Choose the specialists the product needs without exceeding the concurrent specialist limit in settings: `qa-engineer` actually runs the flows, `product-designer` reviews the screens by viewing them, `security-reviewer` joins if there is user data or a network, and `product-manager` marks the criteria. They write their findings without reading one another's reports.
3. Merge findings by severity, remove duplicates, and resolve conflicts by having the two relevant specialists talk to each other directly.
4. Write `reports/product-evaluation-<date>.md`: the verdict (ready, conditional, not ready), findings with their evidence, and areas not tested.
5. Open blocking findings as tasks for their owners.
