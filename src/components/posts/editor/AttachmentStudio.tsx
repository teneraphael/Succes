"use client";

import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  Loader2,
  SlidersHorizontal,
  Type,
  X,
} from "lucide-react";
import { mediaMimeType, selectPreviewSource } from "@/lib/media-preview";
import type { Attachment } from "./useMediaUpload";

export default function AttachmentStudio({
  attachment,
  onRemove,
}: {
  attachment: Attachment;
  onRemove: () => void;
}) {
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [dataUrl, setDataUrl] = useState("");
  const [failedSources, setFailedSources] = useState<string[]>([]);
  const [readingImage, setReadingImage] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState(0);
  const [settings, setSettings] = useState({
    brightness: 100,
    videoStart: 0,
    videoEnd: 10,
    overlayText: "",
  });

  useEffect(() => {
    let objectUrl = "";
    try {
      objectUrl = URL.createObjectURL(attachment.file);
    } catch {}
    setLocalUrl(objectUrl);
    setDataUrl("");
    setFailedSources([]);
    setReadingImage(false);
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment.file]);

  const isVideo = mediaMimeType(attachment.file).startsWith("video/");
  const localFailed =
    localUrl !== null && (!localUrl || failedSources.includes(localUrl));
  // Android WebView may fail to render a blob image. Read the original
  // image directly as a data URL only if its blob preview failed.
  useEffect(() => {
    if (isVideo || !localFailed) return;
    const reader = new FileReader();
    setReadingImage(true);
    reader.onload = () => {
      if (typeof reader.result === "string") setDataUrl(reader.result);
      setReadingImage(false);
    };
    reader.onerror = () => setReadingImage(false);
    reader.readAsDataURL(attachment.file);
    return () => {
      if (reader.readyState === FileReader.LOADING) reader.abort();
    };
  }, [attachment.file, isVideo, localFailed]);

  const src = selectPreviewSource(
    [localUrl, dataUrl, attachment.previewUrl],
    failedSources,
  );
  const markFailed = () => {
    if (src)
      setFailedSources((prev) => (prev.includes(src) ? prev : [...prev, src]));
  };
  // No filter at the default brightness: avoid unnecessary video compositing
  // on browsers/WebViews with limited graphics acceleration.
  const filterStyle =
    settings.brightness === 100
      ? undefined
      : { filter: `brightness(${settings.brightness}%)` };

  useEffect(() => {
    if (isVideo && videoRef.current) {
      const v = videoRef.current;
      const handleTimeUpdate = () => {
        if (
          settings.videoEnd > settings.videoStart &&
          v.currentTime >= settings.videoEnd
        )
          v.currentTime = settings.videoStart;
      };
      v.addEventListener("timeupdate", handleTimeUpdate);
      return () => v.removeEventListener("timeupdate", handleTimeUpdate);
    }
  }, [isVideo, src, settings.videoStart, settings.videoEnd]);

  return (
    <div className="flex flex-col gap-2">
      <div className="relative aspect-[3/4] overflow-hidden rounded-2xl border border-border/40 bg-muted shadow-sm">
        {src && !isVideo ? (
          <img
            key={src}
            src={src}
            style={filterStyle}
            className="absolute inset-0 h-full w-full object-contain"
            alt={attachment.file.name}
            onError={markFailed}
          />
        ) : src && isVideo ? (
          <video
            key={src}
            ref={videoRef}
            src={src}
            style={filterStyle}
            className="absolute inset-0 h-full w-full object-contain"
            muted
            playsInline
            controls
            preload="auto"
            poster={attachment.thumbnailUrl ?? undefined}
            onError={markFailed}
            onLoadedMetadata={(e) => {
              const video = e.currentTarget;
              const d = Number.isFinite(video.duration) ? video.duration : 0;
              setDuration(Math.ceil(d));
              setSettings((prev) => ({ ...prev, videoEnd: d }));
              // Seek just past the first frame so the preview is visible
              // without requiring autoplay on a mobile device.
              if (d > 0 && video.currentTime === 0)
                video.currentTime = Math.min(0.1, d / 2);
            }}
          />
        ) : isVideo &&
          attachment.thumbnailUrl &&
          !failedSources.includes(attachment.thumbnailUrl) ? (
          <img
            src={attachment.thumbnailUrl}
            className="absolute inset-0 h-full w-full object-contain"
            alt="Aperçu de la vidéo"
            onError={() =>
              setFailedSources((prev) => [...prev, attachment.thumbnailUrl!])
            }
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-3 text-center text-xs text-muted-foreground">
            {attachment.isUploading || readingImage || localUrl === null ? (
              <Loader2 className="size-5 animate-spin" />
            ) : (
              <Camera className="size-5" />
            )}
            <span>
              {attachment.isUploading || readingImage || localUrl === null
                ? "Préparation de l’aperçu…"
                : "Aperçu indisponible pour ce format."}
            </span>
          </div>
        )}

        {settings.overlayText && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4 text-center">
            <span className="border-2 border-white bg-black/70 px-3 py-1 text-xs font-black uppercase italic tracking-wide text-white backdrop-blur-sm">
              {settings.overlayText}
            </span>
          </div>
        )}

        <div className="absolute right-2 top-2 z-10 flex items-center gap-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsEditing(!isEditing);
            }}
            aria-label="Modifier l’aperçu"
            className="rounded-full bg-white p-2 text-black shadow-lg"
          >
            {isEditing ? <Check size={16} /> : <SlidersHorizontal size={16} />}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            aria-label="Retirer le média"
            className="rounded-full bg-red-500 p-2 text-white shadow-lg"
          >
            <X size={16} />
          </button>
        </div>

        {attachment.isUploading && (
          <div
            className="pointer-events-none absolute left-2 top-2 rounded-full bg-background/90 p-1.5 shadow-sm"
            aria-label="Téléversement en cours"
          >
            <Loader2 className="size-4 animate-spin text-[#4a90e2]" />
          </div>
        )}
      </div>

      {isEditing && (
        <div className="space-y-3 rounded-2xl border border-[#4a90e2]/10 bg-[#f8faff] p-3 dark:bg-zinc-900">
          <div className="space-y-1.5">
            <div className="flex items-center gap-1 text-[9px] font-black uppercase text-muted-foreground">
              <Type size={10} /> Texte
            </div>
            <input
              type="text"
              placeholder="TEXTE..."
              value={settings.overlayText}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  overlayText: e.target.value.toUpperCase(),
                })
              }
              className="w-full rounded-xl border border-border/40 bg-background p-2 text-[10px] font-bold outline-none"
            />
          </div>

          {isVideo && (
            <div className="space-y-2 border-t border-border/40 pt-2">
              <div className="text-[9px] font-black uppercase text-[#4a90e2]">
                Decouper
              </div>
              <input
                type="range"
                min="0"
                max={duration}
                value={settings.videoStart}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    videoStart: parseInt(e.target.value),
                  })
                }
                className="h-1 w-full accent-[#4a90e2]"
              />
              <input
                type="range"
                min="1"
                max={duration}
                value={settings.videoEnd}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    videoEnd: parseInt(e.target.value),
                  })
                }
                className="h-1 w-full accent-[#4a90e2]"
              />
            </div>
          )}

          <div className="space-y-1 border-t border-border/40 pt-2">
            <span className="text-[9px] font-black uppercase text-muted-foreground">
              Luminosite
            </span>
            <input
              type="range"
              min="50"
              max="150"
              value={settings.brightness}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  brightness: parseInt(e.target.value),
                })
              }
              className="h-1 w-full rounded-full accent-[#4a90e2]"
            />
          </div>
        </div>
      )}
    </div>
  );
}
