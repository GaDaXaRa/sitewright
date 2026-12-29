#!/bin/sh
# What the container does before serving. With any other command —a backup, the seed— it
# just runs it. It starts as root only to hand over the mounted folders, which Docker creates
# as root; nothing of the site runs as root.
set -e
mkdir -p media copias
chown node:node /app media

if [ "$1" != "serve" ]; then
  # `copias` is a folder of the server, and whoever put it there has to be able to use what
  # is left inside: it is lent for as long as the command lasts.
  owner=$(stat -c %u:%g copias)
  chown -R node:node copias
  status=0
  su-exec node "$@" || status=$?
  chown -R "$owner" copias
  exit $status
fi

if ! ls src/migrations/*.ts >/dev/null 2>&1; then
  echo "Esta web no tiene migraciones, así que no hay con qué crear las tablas."
  echo "En el ordenador donde se desarrolla:  npm run migrate:create -- initial"
  echo "Después se sube al repositorio y se vuelve a construir la imagen."
  exit 1
fi

su-exec node npm run migrate

# The pages are written now, with the real content. If it fails the site still works: each
# page is then written on its first visit. What the site had served before goes first, because
# it outlives a restart and wins over what is written here: after `npm run restore`, the site
# kept showing the pages from before.
rm -rf .next/server/route-cache .next/cache/fetch-cache
su-exec node npx next build --experimental-build-mode generate \
  || echo "No se han podido preparar las páginas; se harán con la primera visita."

exec su-exec node node_modules/.bin/next start
