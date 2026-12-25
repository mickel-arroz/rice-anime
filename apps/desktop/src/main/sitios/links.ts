import { hasOwnImage, imageUrl, type Sitio } from "@rice-anime/shared";

/** Los enlaces que trae una página de un Sitio, que pueden ser relativos. */
export function createLinks({ id, url }: Sitio) {
  const parseUrl = (href: string | undefined) => (href ? URL.parse(href, url) : null);

  return {
    /** El enlace, lleve a donde lleve. */
    parseUrl,

    /** El enlace, solo si lleva a ese Sitio. */
    ownUrl(href: string | undefined) {
      const found = parseUrl(href);
      return found?.origin === new URL(url).origin ? found : null;
    },

    /** La URL de una imagen, solo si es de las de ese Sitio. */
    ownImage(src: string | undefined) {
      const found = imageUrl.safeParse(parseUrl(src)?.href).data ?? null;
      return hasOwnImage({ sitio: id, imageUrl: found }) ? found : null;
    },
  };
}
