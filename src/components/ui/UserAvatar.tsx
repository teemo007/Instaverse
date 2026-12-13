import { useState } from "react";

import styles from "./UserAvatar.module.css";

const palette = [
  ["#f9a8d4", "#db2777"],
  ["#fdba74", "#ea580c"],
  ["#a5b4fc", "#4f46e5"],
  ["#86efac", "#16a34a"],
  ["#c4b5fd", "#7c3aed"],
  ["#7dd3fc", "#0284c7"],
  ["#fca5a5", "#dc2626"],
] as const;

const colorsFor = (name: string): readonly [string, string] => {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return palette[Math.abs(hash) % palette.length];
};

// ImageKit resizes on the fly; ask for 2x so the photo stays sharp on retina screens.
const avatarImageUrl = (src: string, size: number): string => {
  if (!src.startsWith("https://")) return src;
  const url = new URL(src);
  const pixels = Math.ceil(size * 2);
  url.searchParams.set("tr", `w-${pixels},h-${pixels},c-at_max,f-auto,q-85`);
  return url.toString();
};

interface UserAvatarProps {
  username: string;
  src?: string | null;
  size?: number;
  ring?: boolean;
}

const UserAvatar = ({ username, src, size = 32, ring = false }: UserAvatarProps) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [from, to] = colorsFor(username);
  const avatar = src && src !== failedSrc ? (
    <img
      className={`${styles.avatar} ${styles.photo}`}
      src={avatarImageUrl(src, size)}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size }}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailedSrc(src)}
    />
  ) : (
    <span
      className={styles.avatar}
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.42),
        background: `linear-gradient(135deg, ${from}, ${to})`,
      }}
    >
      {username.charAt(0) || "?"}
    </span>
  );

  if (!ring) return avatar;

  return (
    <span className={styles.ring}>
      <span className={styles.ringInner}>{avatar}</span>
    </span>
  );
};

export default UserAvatar;
