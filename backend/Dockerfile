# syntax=docker/dockerfile:1
#
# # The API image
#
# What the release workflow pushes as `rudd-api:<version>` and Scaleway
# Serverless Containers runs. It's built from `backend/` and holds a single
# binary, which also carries the migrations (`rudd migrate`).
#
#   docker build -t rudd-api backend/
#
# The compiler matches backend/rust-toolchain.toml. Bump both together.

FROM rust:1.101.0-slim-trixie AS build
WORKDIR /app
# Queries are checked against .sqlx/ instead of a live database.
ENV SQLX_OFFLINE=true

# Dependencies first, in their own layer: they change far less often than
# our code, so most builds reuse this layer.
COPY rust-toolchain.toml Cargo.toml Cargo.lock ./
RUN mkdir src \
    && echo 'fn main() {}' > src/main.rs \
    && touch src/lib.rs \
    && echo 'fn main() {}' > build.rs \
    && cargo build --release --locked \
    && rm -rf src build.rs

COPY build.rs ./
COPY .sqlx .sqlx
COPY migrations migrations
COPY src src
# COPY keeps the files' own timestamps, which can be older than the
# placeholder build above. Touch them so Cargo rebuilds our crate.
RUN touch build.rs src/main.rs src/lib.rs \
    && cargo build --release --locked

# glibc, CA certificates and nothing else: no shell, no package manager.
# `nonroot` runs as an unprivileged user.
FROM gcr.io/distroless/cc-debian13:nonroot
COPY --from=build /app/target/release/rudd /usr/local/bin/rudd
# Scaleway sets PORT; this is for running the image elsewhere.
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/rudd"]
