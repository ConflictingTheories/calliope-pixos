# Self-hosted PixoSpritz Multiplayer & Zone Server
FROM node:22-alpine AS runtime

WORKDIR /app

# Copy workspace manifests for deterministic dependency install
COPY package.json package-lock.json ./
COPY packages/server/package.json packages/server/package.json
COPY packages/specs/package.json packages/specs/package.json
COPY packages/math/package.json packages/math/package.json

RUN npm ci --workspace=pixospritz-server --include-workspace-root=false --omit=dev

# Copy runtime source
COPY packages/math packages/math
COPY packages/specs packages/specs
COPY packages/server packages/server

ENV NODE_ENV=production
ENV PORT=8080

EXPOSE 8080

USER node

CMD ["node", "packages/server/src/main.js"]
