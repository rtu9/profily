FROM mcr.microsoft.com/playwright:v1.55.0-noble
WORKDIR /workspace
COPY package.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/worker ./apps/worker
RUN npm install --workspaces --include-workspace-root
RUN npm run db:generate
USER pwuser
CMD ["npm", "run", "start", "-w", "@app/worker"]
