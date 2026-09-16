FROM node:22-bookworm-slim AS builder
WORKDIR /workspace
ARG NEXT_PUBLIC_APP_NAME="Candidate Platform"
ARG NEXT_PUBLIC_APP_TAGLINE="Verified Structured Hiring"
ARG NEXT_PUBLIC_APP_SLUG="candidate-platform"
ENV NEXT_PUBLIC_APP_NAME=${NEXT_PUBLIC_APP_NAME}
ENV NEXT_PUBLIC_APP_TAGLINE=${NEXT_PUBLIC_APP_TAGLINE}
ENV NEXT_PUBLIC_APP_SLUG=${NEXT_PUBLIC_APP_SLUG}

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/web ./apps/web
RUN npm ci --workspaces --include-workspace-root
RUN npm run build -w @app/web

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder --chown=node:node /workspace/apps/web/out ./out
COPY --from=builder --chown=node:node /workspace/apps/web/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]
