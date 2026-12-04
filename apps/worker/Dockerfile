FROM node:22-bookworm-slim AS builder
WORKDIR /workspace
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/worker ./apps/worker
RUN npm ci --workspaces --include-workspace-root
RUN npm run build -w @app/worker

FROM mcr.microsoft.com/playwright:v1.55.1-noble AS runner
WORKDIR /workspace
ENV NODE_ENV=production
COPY --from=builder --chown=pwuser:pwuser /workspace/package.json /workspace/package-lock.json /workspace/tsconfig.base.json ./
COPY --from=builder --chown=pwuser:pwuser /workspace/packages ./packages
COPY --from=builder --chown=pwuser:pwuser /workspace/apps/worker ./apps/worker
RUN npm ci --workspaces --include-workspace-root
RUN npm run db:generate
USER pwuser
CMD ["npm", "run", "start", "-w", "@app/worker"]
