export const PRODUCT_IMAGE_FALLBACK = "/categories/mobiles-photo.jpg";

const approvedLocalCatalogueImages = new Set([
  "/categories/accessories-photo.jpg",
  "/categories/deals-phone.jpg",
  "/categories/hero-phone.jpg",
  "/categories/hero-smartphone.jpg",
  "/categories/laptops-photo.jpg",
  "/categories/mobiles-photo.jpg",
  "/categories/smartwatches-photo.jpg",
  "/categories/smartwatches.png",
  "/categories/tablets-photo.jpg",
  "/categories/trade-in-phone.jpg",
  "/assets/promos/best-selling-android-phones.png",
  "/assets/promos/best-selling-apple-phones.png",
]);

export function isValidProductImageUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "res.cloudinary.com";
  } catch {
    return false;
  }
}

export function isValidCatalogueImageUrl(value: unknown): value is string {
  if (isValidProductImageUrl(value)) return true;
  if (typeof value !== "string") return false;
  return approvedLocalCatalogueImages.has(value)
    || /^\/uploads\/[A-Za-z0-9][A-Za-z0-9._-]*\.(?:avif|gif|jpe?g|png|webp)$/i.test(value);
}

export function optimizedProductImageUrl(value: unknown): string | undefined {
  if (!isValidCatalogueImageUrl(value)) return undefined;
  if (!isValidProductImageUrl(value)) return value;
  const url = new URL(value);
  const marker = "/image/upload/";
  if (!url.pathname.includes(marker)) return value;
  const [prefix, remainder] = url.pathname.split(marker);
  if (!remainder) return value;
  url.pathname = `${prefix}${marker}f_auto,q_auto,dpr_auto,c_limit,w_900/${remainder}`;
  return url.toString();
}
