FROM node:22-bookworm-slim AS builder
WORKDIR /workspace
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/api ./apps/api
RUN npm ci --workspaces --include-workspace-root
RUN npm run build -w @app/api

FROM node:22-bookworm-slim AS runner
WORKDIR /workspace
ENV NODE_ENV=production
COPY --from=builder --chown=node:node /workspace/package.json /workspace/package-lock.json /workspace/tsconfig.base.json ./
COPY --from=builder --chown=node:node /workspace/packages ./packages
COPY --from=builder --chown=node:node /workspace/apps/api ./apps/api
RUN npm ci --workspaces --include-workspace-root
USER node
EXPOSE 7071
CMD ["npm", "run", "start", "-w", "@app/api"]
