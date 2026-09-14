FROM node:22-bookworm-slim
WORKDIR /workspace
COPY package.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/web ./apps/web
RUN npm install --workspaces --include-workspace-root
EXPOSE 3000
CMD ["npm", "run", "dev", "-w", "@app/web", "--", "--hostname", "0.0.0.0"]
