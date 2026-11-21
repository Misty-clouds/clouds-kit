# {{app.name}}

NestJS API created from the Clouds Kit `{{starter.id}}` starter ({{starter.version}}).

```bash
cp .env.example .env     # PORT (default {{profile.server.port}}), {{profile.server.corsOriginsEnv}}
npm run dev              # watch mode; reads .env — GET /health
npm run typecheck && npm test && npm run build
npm start                # production: set real environment variables, .env is not read
```

Configuration is read once at startup by `src/config.ts`; invalid values stop the process with a
clear message. Add capabilities with Clouds Kit (`clouds-kit kit list`). See `AGENTS.md`.
