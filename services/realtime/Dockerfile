FROM rust:1.91-slim-bookworm AS toolchain
RUN apt-get update && apt-get install -y --no-install-recommends pkg-config libssl-dev && rm -rf /var/lib/apt/lists/*

FROM toolchain AS build
WORKDIR /build
COPY Cargo.toml Cargo.lock ./
COPY src ./src
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/build/target \
    cargo build --release --locked && cp target/release/eclipse-realtime /usr/local/bin/eclipse-realtime

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libssl3 && rm -rf /var/lib/apt/lists/*
COPY --from=build /usr/local/bin/eclipse-realtime /usr/local/bin/
USER 65532:65532
EXPOSE 3011
ENTRYPOINT ["/usr/local/bin/eclipse-realtime"]
