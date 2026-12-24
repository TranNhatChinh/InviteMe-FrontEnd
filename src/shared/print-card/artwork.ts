const folder = "/images/template-studio/collection";

/** White drawings, which need a darker ground to be seen while choosing. */
export const isWhiteArtwork = (src: string) => /print-(dragon|phoenix|hy-white)\./.test(src);

/** Our own drawings, free to use on any paper card. */
export const paperArtwork = [
  "print-dragon.webp",
  "print-phoenix.webp",
  "print-hy-white.svg",
  "print-hy-sky.svg",
  "print-cherry-branch.webp",
  "print-cherry-spray.webp",
  "print-wreath-cherry.webp",
  "print-label-pink.svg",
  "print-hydrangea.webp",
  "print-couple.webp",
  "print-gold-flowers.webp",
  "print-gold-tulip.webp",
  "print-wreath-red.webp",
  "print-wreath-gold.webp",
  "print-wreath-blue.webp",
  "print-corner-red.svg",
  "dragon-phoenix.webp",
  "phoenix-pair.webp",
  "magnolia.webp",
  "calla.webp",
].map((name) => `${folder}/${name}`);
