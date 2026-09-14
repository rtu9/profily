FROM node:22-bookworm-slim
WORKDIR /workspace
COPY package.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/api ./apps/api
RUN npm install --workspaces --include-workspace-root
EXPOSE 7071
CMD ["npm", "run", "dev", "-w", "@app/api"]
