import sharp from "sharp";
import { isHeifImage } from "./media-preview";

const LIMIT_PIXELS = 100_000_000;

// The prebuilt sharp HEIF decoder handles AVIF but not HEVC on many hosts.
// Decode HEIC using bundled libheif only if normal decoding fails.
async function decodeHeif(buffer: Buffer) {
  const {default: decode} = await import("heic-decode");
  const images = await decode.all({buffer});
  try {
    if (!images.length || images[0].width * images[0].height > LIMIT_PIXELS) throw new Error("Dimensions trop importantes");
    const {width,height,data} = await images[0].decode();
    return sharp(Buffer.from(data), {raw:{width,height,channels:4},limitInputPixels:LIMIT_PIXELS});
  } finally {
    images.dispose();
  }
}

export async function normalizePhoto(buffer: Buffer, logo?: Buffer): Promise<{buffer: Buffer; type:string; extension:string}> {
  let input = sharp(buffer, {limitInputPixels:LIMIT_PIXELS,failOn:"error"});
  let metadata: sharp.Metadata;
  let normalized: Buffer;
  try {
    metadata = await input.metadata();
    // Materialize before compositing: sharp composites after resize.
    normalized = await input.autoOrient().resize({width:2560,height:2560,fit:"inside",withoutEnlargement:true}).png().toBuffer();
  } catch (error) {
    if (!isHeifImage(buffer.subarray(0,64))) throw error;
    input = await decodeHeif(buffer);
    metadata = await input.metadata();
    normalized = await input.resize({width:2560,height:2560,fit:"inside",withoutEnlargement:true}).png().toBuffer();
  }
  // Preserve GIF animation when the original is valid (rather than converting
  // a GIF to just the first frame). Still validate the full decode.
  if (metadata.format === "gif" && (metadata.pages ?? 1) > 1) {
    const animated = await sharp(buffer,{animated:true,limitInputPixels:LIMIT_PIXELS,failOn:"error"})
      .resize({width:1280,height:1280,fit:"inside",withoutEnlargement:true}).gif().toBuffer();
    return {buffer:animated,type:"image/gif",extension:"gif"};
  }
  const photo = sharp(normalized);
  const dimensions = await photo.metadata();
  if (logo) {
    const width = Math.max(1, Math.min(180, Math.floor((dimensions.width ?? 1) * 0.24)));
    const watermark = await sharp(logo).resize({width,height:Math.max(1,Math.floor((dimensions.height ?? 1)*0.24)),fit:"inside"}).ensureAlpha(0.7).toBuffer();
    photo.composite([{input:watermark,gravity:"southeast"}]);
  }
  const output = metadata.hasAlpha && !isHeifImage(buffer.subarray(0,64)) && metadata.format !== "heif" ?
    {buffer:await photo.webp({quality:88}).toBuffer(),type:"image/webp",extension:"webp"} :
    {buffer:await photo.flatten({background:"#ffffff"}).jpeg({quality:88,mozjpeg:true}).toBuffer(),type:"image/jpeg",extension:"jpg"};
  return output;
}
