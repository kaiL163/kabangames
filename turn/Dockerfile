FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends coturn iproute2 util-linux && rm -rf /var/lib/apt/lists/*
COPY start.sh /start.sh
ENTRYPOINT ["/bin/sh","/start.sh"]
