FROM rust:1.91-slim-bookworm AS build
WORKDIR /build
COPY Cargo.toml Cargo.lock ./
COPY sql ./sql
COPY src ./src
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/build/target \
    cargo build --release --locked && cp target/release/eclipse-message-core /usr/local/bin/eclipse-message-core

FROM debian:bookworm-slim
COPY --from=build /usr/local/bin/eclipse-message-core /usr/local/bin/
USER 65532:65532
EXPOSE 3012
ENTRYPOINT ["/usr/local/bin/eclipse-message-core"]
