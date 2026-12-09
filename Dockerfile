# Build stage
FROM node:26-alpine AS builder

# Install build dependencies for native modules
RUN apk add --no-cache \
    python3 \
    make \
    g++ \
    git \
    linux-headers \
    libstdc++ \
    libgcc

WORKDIR /app

# Copy package files
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json ./apps/server/
COPY packages/*/package.json ./packages/*/

# Install pnpm
RUN corepack enable pnpm && pnpm install --frozen-lockfile

# Copy source
COPY . .

# Build server
RUN pnpm --filter t3 build:bundle

# Runtime stage
FROM node:26-alpine AS runtime

# Install runtime dependencies for native modules
RUN apk add --no-cache \
    libstdc++ \
    libgcc \
    git \
    openssh-client

WORKDIR /app

# Copy built artifacts
COPY --from=builder /app/apps/server/dist ./apps/server/dist
COPY --from=builder /app/apps/server/package.json ./apps/server/
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages

# Create non-root user
RUN addgroup -g 1000 -S t3 && adduser -u 1000 -S t3 -G t3
RUN chown -R t3:t3 /app
USER t3

# Expose ports
EXPOSE 3000 3001

# Environment
ENV NODE_ENV=production
ENV T3_DATA_DIR=/app/data

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
    CMD node -e "fetch('http://localhost:3000/health').catch(() => process.exit(1))"

CMD ["node", "apps/server/dist/bin.mjs"]