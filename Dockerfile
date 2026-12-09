# syntax=docker/dockerfile:1
#
# Book Club Notes: one image with the API, the built web app and the intro
# video. Two stages:
#   build    installs everything from the lockfile, builds the web app and
#            bundles the server (with its production dependencies) into one file
#   runtime  only that bundle, web/dist and the video: no node_modules, no dev
#            dependencies, no sources, no tests
#
# Node major pinned to the project's requirement (.nvmrc / engines: 24).

FROM node:24-alpine AS build
WORKDIR /app
# The test-only MongoDB download isn't needed to build.
ENV MONGOMS_DISABLE_POSTINSTALL=1
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build -w web && node scripts/build-server.mjs

FROM node:24-alpine AS runtime
ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app
# Same layout as the repo, so the server finds web/dist and the video
# relative to itself exactly as when run from source.
COPY --from=build /app/server/dist/server.mjs ./server/dist/server.mjs
COPY --from=build /app/server/assets/video ./server/assets/video
COPY --from=build /app/web/dist ./web/dist
# The official image's unprivileged user.
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
# Exec form: node gets SIGTERM/SIGINT directly (no shell in between), and the
# server shuts down cleanly on it.
CMD ["node", "server/dist/server.mjs"]
