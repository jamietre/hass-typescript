ARG BUILD_FROM=ghcr.io/home-assistant/amd64-base:latest

# ============ Build Stage ============
FROM $BUILD_FROM AS builder

# Install Node.js and build tools
RUN apk add --no-cache nodejs npm

WORKDIR /build

# Enable pnpm via corepack
RUN corepack enable

# Install dependencies
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

# Copy source and compile TypeScript
COPY src/ ./src/
COPY tsconfig.json ./
RUN pnpm run build

# ============ Runtime Stage ============
FROM $BUILD_FROM

# Install Node.js runtime only (smaller image)
RUN apk add --no-cache nodejs

WORKDIR /app

# Copy compiled code and dependencies from builder
COPY --from=builder /build/dist ./dist
COPY --from=builder /build/node_modules ./node_modules
COPY --from=builder /build/package.json ./

# Copy add-on entry script
COPY addon/run.sh /
RUN chmod a+x /run.sh

# Environment variables
ENV ADDON_MODE=true
ENV NODE_ENV=production

CMD ["/run.sh"]
