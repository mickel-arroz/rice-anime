import { useEffect, useState } from "react";
import styles from "./Avatar.module.css";

/** Foto del Usuario con sesión; `null` mientras carga y cuando no hay. */
export function usePhoto() {
  const [photo, setPhoto] = useState<string | null>(null);

  useEffect(() => {
    window.riceAnime.getPhoto().then(setPhoto);
  }, []);

  return photo;
}

interface AvatarProps {
  name: string;
  photo: string | null;
  size?: "regular" | "small";
}

/** La foto de Google o, si no hay, las iniciales. */
export function Avatar({ name, photo, size = "regular" }: AvatarProps) {
  const className = `${styles.avatar} ${styles[size]}`;
  if (photo) return <img className={className} src={photo} alt="" />;
  return (
    <span className={className} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

function initials(name: string) {
  const words = name.split(/\s+/).filter(Boolean);
  return words
    .slice(0, 2)
    .map((word) => [...word][0]?.toUpperCase())
    .join("");
}
