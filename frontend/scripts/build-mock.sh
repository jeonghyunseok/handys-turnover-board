#!/bin/sh
set -eu
src=$(pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
tar -cf - \
  --exclude=./node_modules --exclude=./.next --exclude=./out \
  --exclude=./app/api --exclude=./app/demo-users \
  --exclude=./app/swagger-ui --exclude=./app/v3 . | tar -xf - -C "$work"
ln -s "$src/node_modules" "$work/node_modules"
cd "$work"
NEXT_PUBLIC_MOCK=1 npx next build
rm -rf "$src/out"
cp -R out "$src/out"
touch "$src/out/.nojekyll"
