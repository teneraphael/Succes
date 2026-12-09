"use client";

import { isHeifImage, mediaMimeType, resizedPhotoDimensions } from "./media-preview";

const MAX_BROWSER_FILE = 64 * 1024 * 1024;

function encodeCanvas(canvas: HTMLCanvasElement, type: string): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Encodage impossible")), type, 0.9));
}

async function canvasPhoto(file: Blob, transparent: boolean) {
  let source: ImageBitmap | HTMLImageElement;
  let url: string | undefined;
  try {
    try {
      source = await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      url = URL.createObjectURL(file);
      source = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("Format non décodable par ce navigateur."));
        img.src = url!;
      });
    }
    try {
      const {width,height} = resizedPhotoDimensions(source.width,source.height);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas indisponible");
      if (!transparent) {
        ctx.fillStyle = "#fff";
        ctx.fillRect(0,0,width,height);
      }
      ctx.drawImage(source,0,0,width,height);
      const blob = await encodeCanvas(canvas, transparent ? "image/png" : "image/jpeg");
      canvas.width = canvas.height = 1;
      return blob;
    } finally {
      if ("close" in source) source.close();
    }
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}

export async function preparePhoto(file: File): Promise<File> {
  const mime = mediaMimeType(file);
  if (!mime.startsWith("image/")) return file;
  if (file.size > MAX_BROWSER_FILE) throw new Error("Cette photo dépasse 64 Mo. Réduisez sa taille puis réessayez.");
  const header = new Uint8Array(await file.slice(0,64).arrayBuffer());
  const heif = isHeifImage(header) || /heic|heif/.test(mime);
  // Preserve animated GIF/WebP and already-small standard files; the server
  // still validates and normalizes the actual content.
  if (!heif && (mime === "image/gif" || /^(image\/webp|image\/png)$/.test(mime) && file.size <= 8 * 1024 * 1024)) return file;
  // Normalize camera JPEGs too: EXIF rotation, oversized images and misleading extensions.
  try {
    let source: Blob = file;
    if (heif) {
      // Native decoding is not reliably supported by Android WebView or Chrome.
      try {
        const {heicTo} = await import("heic-to/next");
        source = await heicTo({blob:file,type:"image/jpeg",quality:0.92});
      } catch {
        // Some devices can decode HEIF natively; try canvas before server fallback.
      }
    }
    const blob = await canvasPhoto(source, !heif && /png|webp/.test(mime));
    const ext = blob.type === "image/png" ? "png" : "jpg";
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + "." + ext, {type:blob.type,lastModified:file.lastModified});
  } catch {
    // Upload original only for the server's verified decoder, never label it
    // as JPEG unless actual conversion succeeded.
    return new File([file],heif ? file.name.replace(/\.[^.]+$/, "") + ".heic" : file.name,{type:heif ? "image/heic" : mime,lastModified:file.lastModified});
  }
}
