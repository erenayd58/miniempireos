---
name: investment-committee
description: Holds an investment committee meeting that collects independent opinions and objections for a project. Use for "should we invest in this", "convene the committee", and continue-or-stop decisions.
argument-hint: "[project or question]"
---

Decision topic: $ARGUMENTS

1. Audit the evidence file: research, customer evidence, financial model. If there is a gap that would change the decision, close it before the meeting.
2. `meeting start --room board --with investment-analyst,financial-analyst,product-strategist,devils-advocate --agenda "..."`. If technical risk is decisive, `software-architect` replaces the strategist.
3. Round one: each member reads the file themselves and writes their position with `meeting say`: the vote and the main reason in a few sentences, the full reasoning in `--details`. It is independent by construction: `meeting show` returns only the caller's own statements until every participant has spoken, members cannot message each other yet, and you do not relay one member's view to another. Votes: invest, conditional, pass.
4. Discussion: once everyone has spoken, ask the one question that matters most, to a named member. Members answer each other directly and briefly, by name, and may change their position, saying why. Each has a ceiling of messages per meeting; nobody has to use it, and a member with nothing new stays quiet. Do not stage an exchange: if the views already agree, move on.
5. If the vote is unanimous, look for the shared blind spot yourself; easy agreement is not evidence.
6. Close the meeting with the reasoning, record your recommendation with `decision add --meeting ...`, and give a written response to the `devils-advocate` objection.
7. Present it to the owner with `ask --blocking`: the votes, the strongest opposing view, your recommendation, and the evidence that would change the decision. The owner makes the final decision.
