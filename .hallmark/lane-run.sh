#!/bin/bash
while read -r route name; do
  [ -z "$route" ] && continue
  node .hallmark/contrast-audit.mjs "https://visibleshelf.store$route" --auth > ".hallmark/sweep2/y-$name.json" 2>".hallmark/sweep2/y-$name.err"
  echo "done $name"
done < "$1"
