"use client";

import { useToast } from "@/components/ui/use-toast";
import { useUploadThing } from "@/lib/uploadthing";
import { useRef, useState } from "react";
import { preparePhoto } from "@/lib/prepare-photo";
import { mediaMimeType } from "@/lib/media-preview";
import { v4 as uuidv4 } from "uuid";

export interface Attachment {
  file: File;
  mediaId?: string;
  previewUrl?: string;
  thumbnailUrl?: string | null;
  isUploading: boolean;
  customId: string; // 🔥 Permet d'identifier le fichier de manière unique entre le client et le serveur
}

export default function useMediaUpload() {
  const { toast } = useToast();

  const preparing = useRef(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploadProgress, setUploadProgress] = useState<number>();
  const [audioAttachment, setAudioAttachment] = useState<Attachment | null>(null);

  const { startUpload, isUploading } = useUploadThing("attachment", {
    onBeforeUploadBegin(files) {
      // On génère un tableau d'objets contenant le fichier renommé et un customId unique
      const prepared = files.map((file) => {
        const extension = file.name.includes(".") ? file.name.split(".").pop() : undefined;
        const type = mediaMimeType(file);
        const prefix = type.startsWith("audio/") ? "audio" : "attachment";
        const customId = uuidv4();
        
        // On intègre le customId directement dans le nom du fichier lu par UploadThing
        const renamedFile = new File(
          [file],
          `${prefix}_${customId}.${extension || (type === "image/heic" ? "heic" : type.split("/")[1] || "bin")}`,
          { type }
        );

        // Retain the original local file for preview (no dependency on the upload copy).
        const previewFile = file.type === type ? file : new File([file], file.name, { type });
        return { renamedFile, previewFile, customId };
      });

      const renamedFiles = prepared.map(p => p.renamedFile);

      // On sépare les médias pour l'affichage de l'UI
      const newAttachments = prepared
        .filter(p => !p.renamedFile.type.startsWith("audio"))
        .map(p => ({ file: p.previewFile, isUploading: true, customId: p.customId }));
      
      const newAudio = prepared
        .filter(p => p.renamedFile.type.startsWith("audio"))
        .map(p => ({ file: p.previewFile, isUploading: true, customId: p.customId }))[0];

      if (newAttachments.length > 0) {
        setAttachments((prev) => [...prev, ...newAttachments]);
      }
      
      if (newAudio) {
        setAudioAttachment(newAudio);
      }

      return renamedFiles;
    },
    onUploadProgress: setUploadProgress,
    onClientUploadComplete(res) {
      setUploadProgress(undefined);
      // On extrait le customId depuis le nom du fichier renvoyé par le serveur
      const getCustomIdFromName = (name: string) => {
        const match = name.match(/_(.*?)\./);
        return match ? match[1] : name;
      };

      // 1. Mise à jour des images / vidéos avec l'ID média définitif du serveur
      setAttachments((prev) =>
        prev.map((a) => {
          const uploadResult = res.find((r) => getCustomIdFromName(r.name) === a.customId);
          if (!uploadResult || !uploadResult.serverData) return a;
          return {
            ...a,
            mediaId: uploadResult.serverData.mediaId, // L'ID du média filigrané en BDD
            previewUrl: uploadResult.serverData.previewUrl,
            thumbnailUrl: uploadResult.serverData.thumbnailUrl,
            isUploading: false,
          };
        })
      );

      // 2. Mise à jour de l'audio
      setAudioAttachment((prev) => {
        if (!prev) return null;
        const uploadResult = res.find((r) => getCustomIdFromName(r.name) === prev.customId);
        if (!uploadResult || !uploadResult.serverData) return prev;
        return {
          ...prev,
          mediaId: uploadResult.serverData.mediaId,
          isUploading: false,
        };
      });
    },
    onUploadError(e) {
      setUploadProgress(undefined);
      setAttachments((prev) => prev.filter((a) => !a.isUploading));
      setAudioAttachment(null);
      const message = e.message.toLowerCase();
      const description = /size|taille|large|big|limit/.test(message)
        ? "Ce fichier est trop volumineux. Choisissez un fichier plus petit, puis réessayez."
        : /type|format|extension|invalid file/.test(message)
          ? "Ce format de fichier n’est pas accepté. Choisissez une photo ou une vidéo compatible."
          : "L’envoi du média a échoué. Vérifiez votre connexion et réessayez.";
      toast({ description });
    },
  });

  async function handleStartUpload(files: File[]) {
    if (isUploading || preparing.current) {
      toast({
        variant: "destructive",
        description: "Un envoi est déjà en cours...",
      });
      return;
    }

    if (files.some(f => !mediaMimeType(f))) {
      toast({ variant: "destructive", description: "Choisissez une photo, une vidéo ou un fichier audio compatible." });
      return;
    }
    const audioFiles = files.filter(f => mediaMimeType(f).startsWith("audio/"));
    const mediaFiles = files.filter(f => !mediaMimeType(f).startsWith("audio/"));

    if (attachments.length + mediaFiles.length > 10) {
      toast({
        variant: "destructive",
        description: "Maximum 10 photos/vidéos par annonce.",
      });
      return;
    }

    if (audioFiles.length > 1) {
      toast({
        variant: "destructive",
        description: "Un seul fichier audio par annonce est autorisé.",
      });
      return;
    }

    preparing.current = true;
    setIsPreparing(true);
    setUploadProgress(0);
    try {
      // Decode sequentially instead of filling mobile memory with several
      // full-resolution camera images at once.
      const ready: File[] = [];
      for (const file of files) ready.push(await preparePhoto(file));
      await startUpload(ready);
    } catch (error) {
      setUploadProgress(undefined);
      toast({variant:"destructive",description:error instanceof Error ? error.message : "Impossible de préparer cette photo."});
    } finally {
      preparing.current = false;
      setIsPreparing(false);
    }
  }

  function removeAttachment(customId: string) {
    setAttachments((prev) => prev.filter((a) => a.customId !== customId));
  }

  function removeAudio() {
    setAudioAttachment(null);
  }

  function reset() {
    setAttachments([]);
    setAudioAttachment(null);
    setUploadProgress(undefined);
  }

  return {
    startUpload: handleStartUpload,
    attachments,
    audioAttachment,
    isUploading: isUploading || isPreparing,
    uploadProgress,
    removeAttachment,
    removeAudio,
    reset,
  };
}
