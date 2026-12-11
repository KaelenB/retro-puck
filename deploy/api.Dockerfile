# retro-puck read-only API (Hono on Node).
FROM node:26-slim AS build
WORKDIR /repo
COPY package.json package-lock.json .npmrc ./
COPY packages/db-types/package.json packages/db-types/
COPY api/package.json api/
COPY web/package.json web/
RUN npm ci --ignore-scripts
COPY tsconfig.base.json ./
COPY packages/db-types packages/db-types
COPY api api
RUN npm run build -w packages/db-types && npm run build -w api
RUN npm ci --omit=dev --ignore-scripts --workspace api --include-workspace-root=false

FROM node:26-slim
ENV NODE_ENV=production PORT=8787 ASSETS_DIR=/data/assets
WORKDIR /app
# Custom images volume; created here so a fresh named volume is owned by the node user.
RUN mkdir -p /data/assets && chown node:node /data/assets
COPY --from=build /repo/node_modules ./node_modules
COPY --from=build /repo/api/package.json ./package.json
COPY --from=build /repo/api/dist ./dist
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://localhost:8787/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server.js"]
