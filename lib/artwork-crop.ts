export type ArtworkCrop = { x: number; y: number; width: number; height: number };

export type ArtworkSelection = { file: File; crop?: ArtworkCrop };
export const PROFILE_BANNER_CROP_RATIO = 4 / 3;

export function artworkMediaUrl(url?: string | null) {
  return url?.replace(/#artwork=[\d,]+$/, "") ?? url;
}

export function withArtworkCrop(url: string, crop?: ArtworkCrop) {
  if (!crop) return url;
  const values = [crop.x, crop.y, crop.width, crop.height].map(value => Math.round(value * 1_000_000));
  return `${url.replace(/#artwork=[^#]*$/, "")}#artwork=${values.join(",")}`;
}

export function readArtworkCrop(url?: string | null): ArtworkCrop | null {
  const match = url?.match(/#artwork=(\d{1,7}),(\d{1,7}),(\d{1,7}),(\d{1,7})$/);
  if (!match) return null;
  const [x, y, width, height] = match.slice(1).map(value => Number(value) / 1_000_000);
  if (width < 0.000001 || height < 0.000001 || x + width > 1.000001 || y + height > 1.000001) return null;
  return { x, y, width, height };
}
