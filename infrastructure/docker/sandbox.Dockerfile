FROM node:20-bookworm-slim AS node
FROM ubuntu:24.04
RUN apt-get update && apt-get install -y --no-install-recommends python3 g++ \
    && rm -rf /var/lib/apt/lists/*
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY workers/judge-worker/bootstrap.py /opt/arena/bootstrap.py
LABEL arena.sandbox.protocol="2"
USER 65534:65534
WORKDIR /work
ENTRYPOINT ["python3", "/opt/arena/bootstrap.py"]
