# syntax=docker/dockerfile:1
# Created by CloudsKit ({{blueprint.id}} {{blueprint.version}}). Project-owned: edit freely.
# Production image for the Next.js web app, served with `next start`. Build context: this folder
# ({{apps.web.path}}).
#
# NEXT_PUBLIC_API_URL is inlined into the browser bundle at build time, so it is a build argument.
# It is the address the *browser* uses to reach the API (the API's published port on your machine),
# not the compose service name.

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
COPY .cloudskit/ ./.cloudskit/
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

FROM deps AS build
ARG NEXT_PUBLIC_API_URL=http://localhost:3000
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build /app/package.json /app/next.config.ts ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
USER node
EXPOSE 3001
CMD ["node_modules/.bin/next", "start", "--hostname", "0.0.0.0", "--port", "3001"]
