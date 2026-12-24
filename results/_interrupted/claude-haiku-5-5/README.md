# Interrupted attempts — Claude Haiku 5.5

These folders preserve attempts that were **not valid benchmark results** because the agent was interrupted before the 40-minute wall clock or $5.00 budget cap by a provider/content-filter or upstream error. They are archived for transparency and are never scored or published as final model results.

- [2026-12-24 attempt 1](2026-12-24-attempt-1/) — provider content filter at 1303s / $0.18 while debugging the start grid; the partial build scored 42/100 if evaluated, but it was not a finished run.
- [2026-12-24 attempt 2](2026-12-24-attempt-2/) — provider content filter at 170s / $0.03 while writing source files.
- [2026-12-24 attempt 3](2026-12-24-attempt-3/) — provider content filter at 375s / $0.06 during headless testing.
- [2026-12-24 attempt 4](2026-12-24-attempt-4/) — adaptive thinking at low effort returned an empty 32,000-reasoning-token response after 184s / $0.02; no deliverable.
- [2026-12-24 attempt 5](2026-12-24-attempt-5/) — provider content filter at 261s / $0.05 while checking visuals after a working build.
- [2026-12-24 attempt 6](2026-12-24-attempt-6/) — runner/agent process terminated externally at 447s / $0.06 while verifying finish and mobile behaviour; working build retained here but not scored.
- [2026-12-24 attempt 7](2026-12-24-attempt-7/) — provider content filter at 89s / $0.02 while writing source files; no deliverable.
- [2026-12-24 attempt 8](2026-12-24-attempt-8/) — provider content filter at 284s / $0.05 after building and testing a first version; partial deliverable retained here but not scored.
- [2026-12-24 attempt 9](2026-12-24-attempt-9/) — provider content filter at 60s / $0.01 while writing source files; no deliverable.

After repeated OpenCode Go provider-side content-filter refusals of benign coding responses, the benchmark run was moved to the same Anthropic Claude Haiku 5.5 model through the OpenRouter route (same catalog pricing). All earlier attempts remain archived here, and attempt 10 completed cleanly with a scored build at [results/claude-haiku-5-5/](../../claude-haiku-5-5/) (46/100).
