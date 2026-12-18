# Pinned by digest so every build starts from the same base image.
# node:26-alpine, Node 26.14.0 on Alpine 3.25 (multi-arch index digest).
ARG NODE_IMAGE=node:26-alpine@sha256:454d0b047f8c94058fee4e5c4c05c6ff84eb61989321c334cbb6f343f295a9eb

# Build stage: all dependencies, produces dist/.
FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html index.js style.css vite.config.js ./
RUN npm run build

# Runtime stage: production dependencies, server code, and dist/ only.
FROM ${NODE_IMAGE} AS runtime
WORKDIR /app
# The pinned base image ships busybox 1.38.0-r9 with known CVEs; the fixed
# build is in the Alpine repository before node:26-alpine picks it up.
RUN apk upgrade --no-cache busybox busybox-binsh ssl_client
COPY package.json package-lock.json ./
# npm is not needed to run the server; removing it drops the scanner
# findings in npm's own bundled dependencies.
RUN npm ci --omit=dev \
 && npm cache clean --force \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
COPY server.js utils.js ./
COPY lib ./lib
COPY prompts ./prompts
COPY --from=build /app/dist ./dist

# Files stay owned by root; the app runs as the image's non-root user.
USER node
EXPOSE 3001
CMD ["node", "server.js"]
