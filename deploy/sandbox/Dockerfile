# Agent sandbox image (SEC-007): the only place agent-written JavaScript may run on a server.
#   docker build -f deploy/sandbox/Dockerfile -t schedmate-sandbox:local .
# What makes the egress block a kernel one and not a JavaScript one (server/sandboxRunner.mjs is only the inner layer):
#   - docker-compose.sandbox.yml starts it with `network_mode: none`: the container has a loopback and nothing else, so no packet leaves it
#   - seccomp-sandbox.json makes socket(2) for anything but AF_UNIX fail with EPERM, and denies ptrace, mount, bpf, keyctl and friends
#   - read-only root, no capabilities, no-new-privileges, an unprivileged user, memory / pids / cpu limits
# The tenant `api` stays on the host side of the channel (stdin / stdout or a unix socket); deploy/sandbox/run.mjs is the entry.
ARG NODE_IMAGE=node:24-alpine
FROM ${NODE_IMAGE}
ENV NODE_ENV=production
WORKDIR /sandbox
COPY server/sandbox.mjs server/sandboxRunner.mjs ./server/
COPY deploy/sandbox/run.mjs ./run.mjs
USER node
ENTRYPOINT ["node", "--permission", "--allow-fs-read=/sandbox", "run.mjs"]
