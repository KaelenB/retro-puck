# retro-puck web app: static build served by nginx, which also proxies /api to the API.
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
COPY web web
RUN npm run build -w packages/db-types && npm run build -w web

FROM nginx:stable-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/web/dist /usr/share/nginx/html
EXPOSE 8080
