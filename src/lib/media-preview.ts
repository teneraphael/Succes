// Some mobile file pickers do not provide a useful MIME type.
const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  jfif: "image/jpeg",
  jpe: "image/jpeg",
  tif: "image/tiff",
  tiff: "image/tiff",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  bmp: "image/bmp",
  heic: "image/heic",
  heif: "image/heif",
  hif: "image/heif",
  heics: "image/heic-sequence",
  heifs: "image/heif-sequence",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
  "3gp": "video/3gpp",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  ogg: "audio/ogg",
  aac: "audio/aac",
};

export function mediaMimeType(file: { name: string; type: string }) {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (Object.prototype.hasOwnProperty.call(MIME_BY_EXTENSION, extension)) return MIME_BY_EXTENSION[extension];
  return /^(image|video|audio)\//i.test(file.type) ? file.type.toLowerCase() : "";
}

export function selectPreviewSource(
  sources: (string | null | undefined)[],
  failed: string[],
) {
  return sources.find((url): url is string => !!url && !failed.includes(url));
}

export function isHeifImage(bytes: Uint8Array) {
  if (bytes.length < 12 || String.fromCharCode(...bytes.slice(4, 8)) !== "ftyp") return false;
  const brands = ["heic", "heix", "hevc", "hevx", "mif1", "msf1", "heis", "hevm"];
  const major = String.fromCharCode(...bytes.slice(8, 12));
  if (major === "avif" || major === "avis") return false;
  if (brands.includes(major)) return true;
  for (let i = 16; i + 4 <= Math.min(bytes.length, 64); i += 4)
    if (brands.includes(String.fromCharCode(...bytes.slice(i, i + 4)))) return true;
  return false;
}

export function resizedPhotoDimensions(width: number, height: number, maxSide = 2560) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) throw new Error("Dimensions invalides.");
  const ratio = Math.min(1, maxSide / Math.max(width, height));
  return {width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio))};
}
