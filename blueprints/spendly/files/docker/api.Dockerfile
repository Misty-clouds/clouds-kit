# syntax=docker/dockerfile:1
# Created by CloudsKit ({{blueprint.id}} {{blueprint.version}}). Project-owned: edit freely.
# Production image for the NestJS API. Build context: this folder ({{apps.api.path}}).
# Configuration comes from the environment at run time (see the project's docker-compose.yml);
# nothing secret is baked into the image.

# 1. Dependencies, including dev tools for the build. Packages that `clouds-kit kit add` vendors
#    live under .cloudskit/vendor and package.json points at them, so that folder is copied too.
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
COPY .cloudskit/ ./.cloudskit/
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

# 2. Compile TypeScript to dist/.
FROM deps AS build
COPY . .
RUN npm run build

# 3. Runtime: production dependencies and the compiled output only.
FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json* ./
COPY .cloudskit/ ./.cloudskit/
RUN (if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi) && npm cache clean --force
COPY --from=build /app/dist ./dist
# The auth module's development user store writes under .data/; compose mounts a volume here.
RUN mkdir -p .data && chown node:node .data
USER node
ENV PORT=3000
EXPOSE 3000
CMD ["node", "--enable-source-maps", "dist/main.js"]
