# The site as an image that runs on any server. How to use it: ENTREGA.md.

FROM node:24-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund
COPY . .
# `compile` leaves out the pages that need the database: at this point there is none. They
# are written when the container starts, next to the one it will really use.
RUN export PAYLOAD_SECRET=build DATABASE_URL=postgres://localhost:5432/none \
  && npm run generate:importmap \
  && npm run generate:types \
  && npx next build --experimental-build-mode compile \
  && npm prune --omit=dev --no-audit --no-fund \
  && rm -rf .next/cache

FROM node:24-alpine
# The Postgres client is for `npm run backup` and `npm run restore`. It has to be as new as
# the server it copies from, or it refuses.
RUN apk add --no-cache postgresql18-client su-exec
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 NPM_CONFIG_UPDATE_NOTIFIER=false
COPY --from=build --chown=node:node /app ./
EXPOSE 3000
ENTRYPOINT ["sh", "scripts/container-start.sh"]
CMD ["serve"]
