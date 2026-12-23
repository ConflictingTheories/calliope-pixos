# Production container for PixoSpritz Dedicated Networked Game & Lobby Gateway Server
# Build from repository root:
#   docker build -f packages/server/Dockerfile -t pixospritz-server .
FROM node:22-alpine

WORKDIR /app

# Install only workspace server dependencies
COPY package.json package-lock.json ./
COPY packages/server/package.json ./packages/server/package.json
COPY packages/specs/package.json ./packages/specs/package.json

RUN npm ci --workspace=pixospritz-server --omit=dev

# Copy game gateway runtime and workspace specs library
COPY packages/specs/index.js ./packages/specs/index.js
COPY packages/specs/src ./packages/specs/src
COPY packages/specs/formats ./packages/specs/formats
COPY packages/specs/constants ./packages/specs/constants
COPY packages/server/src ./packages/server/src

RUN chown -R node:node /app

USER node

ENV NODE_ENV=production
ENV PORT=8080
ENV TRUST_PROXY=1
ENV PIXOS_GATEWAY_REGION=default
# Required in production: set JWT_SECRET and ALLOWED_ORIGINS / PIXOS_CORS_ORIGINS at runtime
# Optional: set PIXOS_GAME_ID, ADMIN_TOKEN, REDIS_URL (for multi-node state store)

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "import('node:http').then(({default:h})=>h.get({hostname:'127.0.0.1',port:process.env.PORT||8080,path:'/api/health'},r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1)))"

CMD ["node", "packages/server/src/main.js"]
