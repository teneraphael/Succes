import { validateRequest } from "@/auth";
import prisma from "@/lib/prisma";
import { createUploadthing, FileRouter } from "uploadthing/next";
import { UploadThingError, UTApi } from "uploadthing/server";
import { MediaType } from "@prisma/client";
import { normalizePhoto } from "@/lib/normalize-photo";
import os from "os";
import ffmpeg from "fluent-ffmpeg";
import ffmpegInstaller from "@ffmpeg-installer/ffmpeg";
import { videoPreview } from "@/lib/video-preview";
import path from "path";
import fs from "fs/promises";

ffmpeg.setFfmpegPath(ffmpegInstaller.path);
const f = createUploadthing();
const utapi = new UTApi();

// Dossier temporaire pour le rendu des filigranes vidéo
const TEMP_DIR = path.join(os.tmpdir(), "dealcity-media");
// Chemin absolu vers ton logo officiel dans le dossier public
const LOGO_PATH = path.join(process.cwd(), "public", "logo.png");

// 🪄 PROCESSOR DE FILIGRANE AVEC TON LOGO INTERNE
async function processMediaWithLogoWatermark(
  fileUrl: string,
  fileType: string,
  fileName: string,
): Promise<{ buffer: Buffer; cleanUp?: () => Promise<void>; type?: string; extension?: string }> {
  // Petite pause de sécurité de 300ms pour s'assurer que le fichier initial est totalement accessible sur le cloud
  await new Promise((resolve) => setTimeout(resolve, 500));

  const response = await fetch(fileUrl);
  if (!response.ok) {
    throw new Error(
      `Impossible de récupérer le fichier sur UploadThing: ${response.statusText}`,
    );
  }

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const uniqueId = `${Date.now()}-${Math.round(Math.random() * 1e4)}`;

  // Images always pass through a real decoder, even if the logo is absent.
  if (fileType.startsWith("image/")) {
    const logo = await fs.readFile(LOGO_PATH).catch(() => undefined);
    return normalizePhoto(buffer, logo);
  }

  try { await fs.access(LOGO_PATH); } catch { return { buffer }; }

  // --- TRAITEMENT VIDÉO ---
  if (fileType.startsWith("video/")) {
    await fs.mkdir(TEMP_DIR, { recursive: true });
    const ext = path.extname(fileName) || ".mp4";
    const tempInputPath = path.join(TEMP_DIR, `in-${uniqueId}${ext}`);
    const tempOutputPath = path.join(TEMP_DIR, `out-${uniqueId}${ext}`);

    await fs.writeFile(tempInputPath, buffer);

    return new Promise((resolve, reject) => {
      ffmpeg(tempInputPath)
        .input(LOGO_PATH)
        .complexFilter([
          // Redimensionne le logo à 150px de large à la volée et le cale en bas à droite à 20px des bords
          "[1:v]scale=150:-1[wm];[0:v][wm]overlay=W-w-20:H-h-20",
        ])
        .output(tempOutputPath)
        .outputOptions("-preset ultrafast")
        .on("end", async () => {
          try {
            const processedBuffer = await fs.readFile(tempOutputPath);

            const cleanUp = async () => {
              await fs.unlink(tempInputPath).catch(() => {});
              await fs.unlink(tempOutputPath).catch(() => {});
            };

            resolve({ buffer: processedBuffer, cleanUp });
          } catch (err) {
            reject(err);
          }
        })
        .on("error", async (err) => {
          await fs.unlink(tempInputPath).catch(() => {});
          await fs.unlink(tempOutputPath).catch(() => {});
          reject(err);
        })
        .run();
    });
  }

  return { buffer };
}

export const fileRouter = {
  // --- UPLOAD AVATAR (Pas de filigrane sur la photo de profil) ---
  avatar: f({
    image: { maxFileSize: "512KB" },
  })
    .middleware(async () => {
      const { user } = await validateRequest();
      if (!user) throw new UploadThingError("Unauthorized");
      return { user };
    })
    .onUploadComplete(async ({ metadata, file }) => {
      const oldAvatarUrl = metadata.user.avatarUrl;

      if (oldAvatarUrl) {
        const key = oldAvatarUrl.split(
          `/a/${process.env.NEXT_PUBLIC_UPLOADTHING_APP_ID}/`,
        )[1];
        if (key) await utapi.deleteFiles(key);
      }

      const newAvatarUrl = file.ufsUrl.replace(
        `/b/`,
        `/a/${process.env.NEXT_PUBLIC_UPLOADTHING_APP_ID}/`,
      );

      await prisma.user.update({
        where: { id: metadata.user.id },
        data: { avatarUrl: newAvatarUrl },
      });

      return { avatarUrl: newAvatarUrl };
    }),

  // --- UPLOAD BANNIÈRE / COVER COUVERTURE (Pas de filigrane) ---
  coverPicture: f({
    image: { maxFileSize: "4MB", maxFileCount: 1 },
  })
    .middleware(async () => {
      const { user } = await validateRequest();
      if (!user) throw new UploadThingError("Unauthorized");

      // On récupère l'utilisateur actuel en BDD pour obtenir l'ancienne coverUrl au besoin
      const dbUser = await prisma.user.findUnique({
        where: { id: user.id },
        select: { id: true, coverUrl: true },
      });

      if (!dbUser) throw new UploadThingError("User not found");
      return { user: dbUser };
    })
    .onUploadComplete(async ({ metadata, file }) => {
      // Cast explicite en string | null pour empêcher l'inférence en type 'never'
      const oldCoverUrl = metadata.user.coverUrl as string | null;

      // Nettoyage de l'ancienne image de couverture si elle existait sur UploadThing
      if (oldCoverUrl) {
        const key = oldCoverUrl.split(
          `/a/${process.env.NEXT_PUBLIC_UPLOADTHING_APP_ID}/`,
        )[1];
        if (key)
          await utapi
            .deleteFiles(key)
            .catch((e) =>
              console.error("Erreur suppression ancienne cover:", e),
            );
      }

      // Formatage de la nouvelle URL personnalisée sécurisée
      const newCoverUrl = file.ufsUrl.replace(
        `/b/`,
        `/a/${process.env.NEXT_PUBLIC_UPLOADTHING_APP_ID}/`,
      );

      // Enregistrement en base de données
      await prisma.user.update({
        where: { id: metadata.user.id },
        data: { coverUrl: newCoverUrl },
      });

      return { coverUrl: newCoverUrl };
    }),

  // --- UPLOAD STUDIO (MULTIMÉDIA FILIGRANÉ AVEC TON LOGO PROPRE) ---
  attachment: f({
    image: { maxFileSize: "64MB", maxFileCount: 10 },
    video: { maxFileSize: "512MB", maxFileCount: 5 },
    audio: { maxFileSize: "32MB", maxFileCount: 1 },
  })
    .middleware(async () => {
      const { user } = await validateRequest();
      if (!user) throw new UploadThingError("Unauthorized");
      return { userId: user.id };
    })
    .onUploadComplete(async ({ file }) => {
      let detectedType: MediaType;
      let processed: { buffer: Buffer; cleanUp?: () => Promise<void>; type?: string; extension?: string } | undefined;
      let uploadedReplacement = false;
      let finalUrl = file.ufsUrl.replace(
        `/b/`,
        `/a/${process.env.NEXT_PUBLIC_UPLOADTHING_APP_ID}/`,
      );

      if (file.type.startsWith("video")) {
        detectedType = "VIDEO" as MediaType;
      } else if (file.type.startsWith("audio")) {
        detectedType = "AUDIO" as MediaType;
      } else {
        detectedType = "IMAGE" as MediaType;
      }

      // Application du logo en filigrane uniquement pour les images et vidéos
      if (detectedType === "IMAGE" || detectedType === "VIDEO") {
        try {
          // 1. Appliquer le filigrane image/vidéo à partir de ton logo.png
          processed = await processMediaWithLogoWatermark(file.ufsUrl,file.type,file.name);
          const name = processed.extension ? file.name.replace(/\.[^.]+$/, "") + "." + processed.extension : file.name;
          const uploadFile = new File([new Uint8Array(processed.buffer)],name,{type:processed.type ?? file.type});
          const uploadResponse = await utapi.uploadFiles(uploadFile);
          if (!uploadResponse.data) throw new Error("Échec de l’envoi de la version compatible.");
          finalUrl = uploadResponse.data.ufsUrl;
          uploadedReplacement = true;
        } catch (error) {
          console.error("Traitement média impossible :", error);
          if (detectedType === "IMAGE") {
            // Do not create a database record for an undecodable or badly
            // converted image; the client can retry without publishing it.
            throw new UploadThingError("Photo illisible ou format non pris en charge. Réessayez avec une photo JPEG, PNG ou HEIC valide.");
          }
        } finally {
          if (processed?.cleanUp) await processed.cleanUp();
        }
      }

      // Generate a real frame before publication, so sharing does not need
      // to decode the video again. Legacy posts use the preview route fallback.
      let thumbnailUrl: string | undefined;
      if (detectedType === "VIDEO") {
        try {
          const thumbnail = await videoPreview(finalUrl, null, true);
          const result = await utapi.uploadFiles(
            new File([new Uint8Array(thumbnail)], `${file.key}-preview.jpg`, {
              type: "image/jpeg",
            }),
          );
          thumbnailUrl = result.data?.ufsUrl;
        } catch {
          console.warn(
            "Video thumbnail unavailable; it will be retried when shared.",
          );
        }
      }

      // Enregistrement de la référence média finale dans ta base de données Prisma
      const media = await prisma.media.create({
        data: {
          url: finalUrl,
          type: detectedType,
          ...(thumbnailUrl && { settings: { thumbnailUrl } }),
        },
      });

      // Keep the input intact until the compatible image is stored AND its
      // database record exists. Delete only this upload, not the user's file.
      if (uploadedReplacement) await utapi.deleteFiles(file.key).catch(e=>console.error("Nettoyage du fichier temporaire :",e));

      // 🔥 CRUCIAL : On renvoie le mediaId au client pour alimenter l'état local dans useMediaUpload
      return { mediaId: media.id, previewUrl: finalUrl, thumbnailUrl: thumbnailUrl ?? null };
    }),
} satisfies FileRouter;

export type AppFileRouter = typeof fileRouter;
