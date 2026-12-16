# The optional worker: reads pages that need a real browser. The website and the edge function do not need it.
#   docker build -t forma-worker .
#   docker run --init --stop-timeout 45 --env-file <file outside this folder> forma-worker
# See docs/operations/worker.md.

# The TypeScript reader as one file, so the image needs no packages from npm.
FROM node:24-bookworm-slim AS reader
WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY src src
COPY scripts/edge scripts/edge
COPY supabase/functions/retrieve supabase/functions/retrieve
RUN npx esbuild scripts/edge/parse-cli.ts --bundle --platform=node --format=cjs --target=node24 --conditions=browser --main-fields=browser,module,main --outfile=parse-cli.cjs
# The worker only needs to know which hosts belong to which store.
RUN mkdir /records && find src/retailers/stores -name manifest.json -exec cp --parents {} /records \;

FROM python:3.11-slim-bookworm
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PLAYWRIGHT_BROWSERS_PATH=/opt/browsers \
    FORMA_QUEUE_DIR=/work/queue FORMA_CACHE_DIR=/work/cache FORMA_PARSE_COMMAND="node /app/parse-cli.cjs"
WORKDIR /app/worker
COPY worker/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
 && python -m playwright install --with-deps firefox \
 && rm -rf /var/lib/apt/lists/*
COPY --from=reader /usr/local/bin/node /usr/local/bin/node
COPY --from=reader /app/parse-cli.cjs /app/
COPY --from=reader /records/ /app/
COPY worker/forma_worker forma_worker
RUN node --version && useradd --create-home worker && mkdir /work && chown worker /work
USER worker
HEALTHCHECK --interval=60s --timeout=10s --start-period=60s CMD ["python", "-m", "forma_worker", "healthy"]
CMD ["python", "-m", "forma_worker", "serve"]
