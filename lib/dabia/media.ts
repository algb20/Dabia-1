// قواعد وسائط المنتج — مشتركة بين صفحة الرفع والخادم، نقيّة وقابلة للاختبار
export const MAX_PHOTOS = 5
/** الفيديو أقصر من هذا الحدّ: 10.9 ثانية تُقبل، و11 لا. */
export const VIDEO_LIMIT_SECONDS = 11
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024

// الامتداد من هذه القائمة لا من اسم الملف. SVG وHTML ممنوعان: رابطهما العام يشغّل سكربتاً.
const IMAGE: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" }
const VIDEO: Record<string, string> = { "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov", "video/3gpp": "3gp" }
const BY_EXT: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", avif: "image/avif",
  mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", mov: "video/quicktime", "3gp": "video/3gpp",
}

export type MediaKind = "image" | "video"

/** نوع الملف: بعض هواتف أندرويد تترك النوع فارغاً، فيُؤخذ من الامتداد. */
export function mediaType(type: string, name: string): string {
  return (type || BY_EXT[(name.split(".").pop() ?? "").toLowerCase()] || "").toLowerCase().split(";")[0].trim()
}

export function checkUpload(kind: MediaKind, type: string, size: number): { ext: string } | { error: string } {
  const ext = (kind === "video" ? VIDEO : IMAGE)[type]
  if (!ext) return { error: kind === "video" ? "Use an MP4, MOV or WebM video." : "Use a JPG, PNG, WebP or GIF photo." }
  if (!Number.isFinite(size) || size <= 0) return { error: "This file is empty." }
  if (size > (kind === "video" ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES))
    return { error: kind === "video" ? "Video too large (max 50MB)" : "Image too large (max 8MB)" }
  return { ext }
}

export const videoTooLong = (seconds: number): boolean => !(seconds > 0 && seconds < VIDEO_LIMIT_SECONDS)

/** ما يُعرض في صفحة المنتج بالترتيب: الصور بلا تكرار ثم الفيديو. */
export function gallery(image: string, images: unknown, video: unknown): { kind: MediaKind; src: string }[] {
  const web = (u: unknown): u is string => typeof u === "string" && /^https?:\/\//.test(u)
  const photos = [...new Set([image, ...(Array.isArray(images) ? images : [])].filter(web))].slice(0, MAX_PHOTOS)
  return [...photos.map(src => ({ kind: "image" as const, src })), ...(web(video) ? [{ kind: "video" as const, src: video }] : [])]
}
