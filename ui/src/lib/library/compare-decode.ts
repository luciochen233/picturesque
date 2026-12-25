import type { Size } from "./compare-geometry";

/** Resolves once the image can be painted without a wait. */
async function decoded(img: HTMLImageElement): Promise<boolean> {
  try {
    if (typeof img.decode === "function") await img.decode();
    else
      await new Promise((resolve, reject) => {
        img.addEventListener("load", resolve, { once: true });
        img.addEventListener("error", reject, { once: true });
      });
    return true;
  } catch {
    // A browser may refuse to decode ahead an image that it can show.
    return img.complete && img.naturalWidth > 0;
  }
}

/**
 * Attachment that loads `url` into an `<img>` and reports when it has been
 * decoded or has failed, unless the image was replaced before. The memory
 * is given back as soon as the element goes away.
 */
export function loadImage(
  url: string,
  onsettled: (ok: boolean, size: Size) => void,
): (img: HTMLImageElement) => () => void {
  return (img) => {
    let current = true;
    img.src = url;
    void decoded(img).then((ok) => {
      if (current)
        onsettled(ok, { width: img.naturalWidth, height: img.naturalHeight });
    });
    return () => {
      current = false;
      img.removeAttribute("src");
    };
  };
}
