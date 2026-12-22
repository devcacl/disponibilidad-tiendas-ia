<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Project guide

## Map
- `lib/data.ts`: the only access point to the data.
- `lib/calculations.ts`: every calculation. Used by the screen, the agent and the MCP server.
- `lib/tools.ts`: agent capabilities. Adding one here publishes it in the chat and in MCP.
- `lib/agent.ts`: loop, rules, model fallback, trace and cost.
- `lib/models.ts`: model route and prices.
- `lib/verify.ts`: flags numbers in the answer that did not come from the data.
- `lib/mcp.ts` and `app/api/mcp`: the same tools for external assistants. Closed by default.
- `lib/channels.ts`: web and Telegram share the same agent, audit log and alerts.
- `lib/alerts.ts`: Telegram notices to the person in charge of the AI. `lib/audit.ts`: optional Supabase audit log.
- `docs/spec.md`: what is built and how it is checked. Change the spec before the code.
- `evals/`: questions with expected answers. Spends credit; `npm test` does not.

## Language
- Code, comments, SQL, tests and commits in English.
- Everything the user sees (UI, agent answers, README) in Spanish.

## Invariants
- The model picks the function; the code computes. Data is never made up: if it is missing, say so.
- "No data" and "zero" are different.
- Actions are proposed and a person approves them. Never say something was sent if it was not.
- Keys only on the server. Never in the browser, in git or in logs.
- Every input is validated with zod. AI text is rendered as text, never as HTML.
- If the agent rules change, bump `PROMPT_VERSION` and run the eval.

## Verification
```sh
npm run lint && npm run typecheck && npm test && npm run build
npm run eval
```

## Commits
Small, in English, Conventional Commits: `feat(agent): detect provider outages`.
Everything green before each one.
