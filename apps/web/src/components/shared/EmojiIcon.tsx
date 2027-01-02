'use client';

import { useEffect, useState } from 'react';

/**
 * EmojiIcon — renders an emoji as a Twemoji SVG so category icons look
 * identical on every OS/browser (native emoji fonts are platform-styled:
 * Segoe on Windows, Noto on Android, Apple on iOS/macOS).
 *
 * Asset resolution, in order:
 *   1. /twemoji/<codepoint>.svg            — vendored copy (see
 *      apps/web/scripts/fetch-twemoji.cjs; covers every icon shipped in the
 *      category seeds + admin preset gallery)
 *   2. jsDelivr's twemoji mirror           — any emoji not vendored yet
 *   3. the native emoji glyph              — both sources unreachable
 *
 * Twemoji artwork is CC-BY 4.0 (attribution: apps/web/public/twemoji/README.md).
 */

const LOCAL_BASE = '/twemoji';
const CDN_BASE = 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg';

/** Emoji → twemoji asset codepoint. The variation selector U+FE0F is dropped
 *  for non-ZWJ sequences (`❤️` → `2764.svg`, `1⃣` → `31-20e3.svg`) but kept
 *  wherever it appears in ZWJ sequences (`🏳️‍🌈` → `1f3f3-fe0f-200d-1f308.svg`,
 *  `👨‍⚕️` → `1f468-200d-2695-fe0f.svg`) — that is the filename convention
 *  jdecked/twemoji ships. */
export function twemojiCodePoint(emoji: string): string {
  const points: string[] = [];
  for (const ch of emoji.trim()) {
    points.push(ch.codePointAt(0)!.toString(16));
  }
  const hasZwj = points.includes('200d');
  return points.filter((p) => hasZwj || p !== 'fe0f').join('-');
}

export default function EmojiIcon({
  emoji,
  className = 'w-6 h-6 inline-block align-[-0.1em]',
  alt,
}: {
  /** The emoji to render (e.g. platform_categories.icon_emoji). */
  emoji: string;
  className?: string;
  /** Accessible label; omit to mark the icon decorative (the caller's text
   *  already names the category). */
  alt?: string;
}) {
  const localSrc = `${LOCAL_BASE}/${twemojiCodePoint(emoji)}.svg`;
  const [src, setSrc] = useState(localSrc);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setSrc(`${LOCAL_BASE}/${twemojiCodePoint(emoji)}.svg`);
    setFailed(false);
  }, [emoji]);

  if (failed) {
    return (
      <span className={className} role="img" aria-label={alt || emoji}>
        {emoji}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt ?? ''}
      role={alt ? 'img' : undefined}
      className={className}
      loading="lazy"
      draggable={false}
      onError={() => {
        if (src.startsWith(CDN_BASE)) setFailed(true);
        else setSrc(`${CDN_BASE}/${twemojiCodePoint(emoji)}.svg`);
      }}
    />
  );
}
