# Dockerfile for Next.js Frontend

# 1. Build Stage
FROM node:22-alpine AS builder
WORKDIR /app

# Install dependencies for native modules
RUN apk add --no-cache libc6-compat

# Copy package files first for better caching
COPY package*.json ./

# Install all dependencies (including dev dependencies for build)
# First remove package-lock.json if it exists to avoid sync issues
RUN rm -f package-lock.json && npm install --legacy-peer-deps && npm cache clean --force

# Copy source code
COPY . .

# Build the Next.js application
RUN npm run build

# 2. Production Stage
FROM node:22-alpine AS runner
WORKDIR /app

# Create non-root user for security
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

# Install runtime dependencies
RUN apk add --no-cache libc6-compat

# Copy package.json for production dependencies
COPY package*.json ./

# Install only production dependencies
RUN npm install --omit=dev --legacy-peer-deps && npm cache clean --force

# Copy built application from builder stage
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next ./.next
COPY --from=builder /app/next.config.ts ./next.config.ts

# Switch to non-root user
USER nextjs

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:3000/api/health || exit 1

# Start the application
CMD ["npm", "start"]
