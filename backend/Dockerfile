# Dockerfile for Rust Backend

# 1. Builder Stage
FROM rust:1.88-slim as builder

# Install build dependencies
RUN apt-get update && apt-get install -y \
    pkg-config \
    libssl-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /usr/src/app

# Copy manifests and cache dependencies
COPY Cargo.toml Cargo.lock ./
COPY migrations ./migrations
COPY .sqlx ./.sqlx

# Set SQLx to offline mode
ENV SQLX_OFFLINE=true

# Build dependencies only (creates dummy main.rs)
RUN mkdir src && echo "fn main() {}" > src/main.rs
RUN cargo build --release
RUN rm -rf src

# Copy source code and build final binary
COPY ./src ./src
RUN touch src/main.rs && cargo build --release

# 2. Production Stage
FROM debian:bookworm-slim

# Install runtime dependencies
RUN apt-get update && apt-get install -y \
    libssl3 \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Create non-root user
RUN useradd -r -s /bin/false appuser

WORKDIR /app

# Copy binary and migrations
COPY --from=builder /usr/src/app/target/release/rust-auth ./
COPY --from=builder /usr/src/app/migrations ./migrations

# Change ownership to non-root user
RUN chown -R appuser:appuser /app
USER appuser

EXPOSE 8080

CMD ["./rust-auth"]