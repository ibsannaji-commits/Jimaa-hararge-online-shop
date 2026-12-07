/**
 * Compresses an uploaded image File client-side using HTML5 Canvas
 * before saving to reduce payload size and improve page load speed.
 */
export async function compressProductImage(
  file: File,
  maxWidth = 960,
  quality = 0.78
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const width = Math.round(img.width * scale);
        const height = Math.round(img.height * scale);

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(compressedDataUrl);
      };
      img.onerror = () => reject(new Error('Failed to load image for compression'));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

// =========================================================================
// PHASE 8: BASMATI MEDIA VALIDATION, COMPRESSION, POSTERS & EMBED PARSER
// =========================================================================

export const MAX_BASMATI_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_BASMATI_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_BASMATI_VIDEO_SECONDS = 60; // 60 seconds max

const ALLOWED_PHOTO_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_PHOTO_EXT = /\.(jpe?g|png|webp)$/i;
const ALLOWED_VIDEO_MIMES = new Set(['video/mp4']);
const ALLOWED_VIDEO_EXT = /\.mp4$/i;

export function validateBasmatiPhotoFile(file: File): void {
  const mime = (file.type || '').toLowerCase();
  if (!ALLOWED_PHOTO_MIMES.has(mime) || !ALLOWED_PHOTO_EXT.test(file.name)) {
    throw new Error('Allowed photo formats: JPG, PNG, or WEBP only.');
  }
  if (file.size <= 0 || file.size > MAX_BASMATI_PHOTO_BYTES) {
    throw new Error('Photo exceeds the maximum 10 MB limit.');
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, quality);
  });
}

async function encodeCanvasBestFormat(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<{ blob: Blob; mime: 'image/webp' | 'image/jpeg'; ext: 'webp' | 'jpg' }> {
  const webpBlob = await canvasToBlob(canvas, 'image/webp', quality);
  if (webpBlob && webpBlob.type === 'image/webp' && webpBlob.size > 0) {
    return { blob: webpBlob, mime: 'image/webp', ext: 'webp' };
  }
  const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', quality);
  if (!jpgBlob) {
    throw new Error('Failed to encode compressed image.');
  }
  return { blob: jpgBlob, mime: 'image/jpeg', ext: 'jpg' };
}

export interface CompressedBasmatiPhotoResult {
  mainBlob: Blob;
  mainMime: 'image/webp' | 'image/jpeg';
  mainExt: 'webp' | 'jpg';
  thumbBlob: Blob;
  thumbMime: 'image/webp' | 'image/jpeg';
  thumbExt: 'webp' | 'jpg';
  originalBytes: number;
  compressedBytes: number;
}

/**
 * Compresses a Basmati photo client-side before upload AND produces a lightweight
 * 420px thumbnail for slow 3G mobile grid rendering.
 */
export async function compressBasmatiPhotoToBlobs(
  file: File
): Promise<CompressedBasmatiPhotoResult> {
  validateBasmatiPhotoFile(file);

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode selected photo.'));
      el.src = objectUrl;
    });

    const maxMainWidth = 1440;
    const mainScale = img.width > maxMainWidth ? maxMainWidth / img.width : 1;
    const mainCanvas = document.createElement('canvas');
    mainCanvas.width = Math.max(1, Math.round(img.width * mainScale));
    mainCanvas.height = Math.max(1, Math.round(img.height * mainScale));
    const mainCtx = mainCanvas.getContext('2d');
    if (!mainCtx) throw new Error('Canvas unavailable.');
    mainCtx.drawImage(img, 0, 0, mainCanvas.width, mainCanvas.height);

    const mainEncoded = await encodeCanvasBestFormat(mainCanvas, 0.82);

    // Lightweight thumbnail (<= 420px wide) for slow 3G connections
    const maxThumbWidth = 420;
    const thumbScale = img.width > maxThumbWidth ? maxThumbWidth / img.width : 1;
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = Math.max(1, Math.round(img.width * thumbScale));
    thumbCanvas.height = Math.max(1, Math.round(img.height * thumbScale));
    const thumbCtx = thumbCanvas.getContext('2d');
    if (!thumbCtx) throw new Error('Thumbnail canvas unavailable.');
    thumbCtx.drawImage(img, 0, 0, thumbCanvas.width, thumbCanvas.height);

    const thumbEncoded = await encodeCanvasBestFormat(thumbCanvas, 0.7);

    return {
      mainBlob: mainEncoded.blob,
      mainMime: mainEncoded.mime,
      mainExt: mainEncoded.ext,
      thumbBlob: thumbEncoded.blob,
      thumbMime: thumbEncoded.mime,
      thumbExt: thumbEncoded.ext,
      originalBytes: file.size,
      compressedBytes: mainEncoded.blob.size,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface ValidatedBasmatiVideoResult {
  durationSeconds: number;
  posterBlob: Blob | null;
  posterMime: 'image/webp' | 'image/jpeg' | null;
  posterExt: 'webp' | 'jpg' | null;
}

/**
 * Validates MP4 type, <= 50 MB size, <= 60s duration, and captures a lightweight poster thumbnail.
 */
export async function validateAndInspectBasmatiVideo(
  file: File
): Promise<ValidatedBasmatiVideoResult> {
  const mime = (file.type || '').toLowerCase();
  if (!ALLOWED_VIDEO_MIMES.has(mime) || !ALLOWED_VIDEO_EXT.test(file.name)) {
    throw new Error('Allowed video format: MP4 (.mp4) only. For longer videos, paste a YouTube or TikTok link.');
  }
  if (file.size <= 0 || file.size > MAX_BASMATI_VIDEO_BYTES) {
    throw new Error('Video exceeds the maximum 50 MB limit. Use MP4 <= 50 MB or share a YouTube/TikTok link.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise<ValidatedBasmatiVideoResult>((resolve, reject) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;

      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Could not read MP4 video duration metadata. Try a standard H.264 MP4 clip.'));
        }
      }, 12000);

      video.onloadedmetadata = () => {
        const duration = Number(video.duration);
        if (!Number.isFinite(duration) || duration <= 0) {
          window.clearTimeout(timer);
          settled = true;
          reject(new Error('Invalid MP4 duration metadata.'));
          return;
        }
        if (duration > MAX_BASMATI_VIDEO_SECONDS) {
          window.clearTimeout(timer);
          settled = true;
          reject(
            new Error(
              `Video duration is ${Math.ceil(duration)}s, exceeding the 60s limit. Upload <= 60s MP4 or paste a YouTube/TikTok link.`
            )
          );
          return;
        }

        // Capture a poster frame near the start
        const seekTarget = Math.min(0.4, Math.max(0.05, duration * 0.1));
        video.currentTime = seekTarget;

        video.onseeked = async () => {
          window.clearTimeout(timer);
          if (settled) return;
          settled = true;
          try {
            const w = video.videoWidth || 640;
            const h = video.videoHeight || 360;
            const targetW = Math.min(480, w);
            const targetH = Math.max(1, Math.round((targetW / w) * h));
            const canvas = document.createElement('canvas');
            canvas.width = targetW;
            canvas.height = targetH;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(video, 0, 0, targetW, targetH);
              const encoded = await encodeCanvasBestFormat(canvas, 0.72);
              resolve({
                durationSeconds: Math.round(duration * 10) / 10,
                posterBlob: encoded.blob,
                posterMime: encoded.mime,
                posterExt: encoded.ext,
              });
              return;
            }
          } catch {
            // Non-blocking fallback if frame capture fails on a specific codec
          }
          resolve({
            durationSeconds: Math.round(duration * 10) / 10,
            posterBlob: null,
            posterMime: null,
            posterExt: null,
          });
        };

        video.onerror = () => {
          window.clearTimeout(timer);
          if (!settled) {
            settled = true;
            reject(new Error('Unsupported MP4 video encoding. Please use H.264 MP4.'));
          }
        };
      };

      video.onerror = () => {
        window.clearTimeout(timer);
        if (!settled) {
          settled = true;
          reject(new Error('Could not load MP4 video metadata.'));
        }
      };

      video.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface ParsedExternalVideoLink {
  platform: 'youtube' | 'tiktok';
  canonicalUrl: string;
  embedUrl: string;
  thumbnailUrl: string | null;
}

const SAFE_VIDEO_ID_RE = /^[a-zA-Z0-9_\-]+$/;

/**
 * Strictly parses HTTPS YouTube or TikTok URLs and returns sanitized embed & thumbnail URLs.
 */
export function parseExternalVideoUrl(rawUrl: string): ParsedExternalVideoLink {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Please enter a valid YouTube or TikTok HTTPS link.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Only secure https:// YouTube or TikTok links are allowed.');
  }

  const host = parsed.hostname.toLowerCase();

  // YouTube
  if (
    host === 'youtu.be' ||
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com'
  ) {
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = parsed.pathname.split('/').filter(Boolean)[0] || '';
    } else if (parsed.pathname === '/watch') {
      videoId = parsed.searchParams.get('v') || '';
    } else {
      const parts = parsed.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
        videoId = parts[1];
      }
    }

    if (!videoId || !SAFE_VIDEO_ID_RE.test(videoId) || videoId.length < 6 || videoId.length > 32) {
      throw new Error('Could not detect a valid YouTube video ID from that link.');
    }

    return {
      platform: 'youtube',
      canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`,
      thumbnailUrl: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
    };
  }

  // TikTok
  if (host === 'tiktok.com' || host === 'www.tiktok.com' || host === 'm.tiktok.com') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    const videoIdx = parts.findIndex((p) => p === 'video');
    const videoId = videoIdx >= 0 ? parts[videoIdx + 1] || '' : '';

    if (!videoId || !/^\d{6,30}$/.test(videoId)) {
      throw new Error(
        'Please use a full TikTok video URL containing /video/<id> (e.g. https://www.tiktok.com/@user/video/7123456789).'
      );
    }

    return {
      platform: 'tiktok',
      canonicalUrl: `https://www.tiktok.com/video/${videoId}`,
      embedUrl: `https://www.tiktok.com/embed/v2/${videoId}`,
      thumbnailUrl: null,
    };
  }

  throw new Error('Only YouTube (youtube.com / youtu.be) and TikTok (tiktok.com) video links are allowed.');
}

export interface ParsedLiveStreamLink {
  platform: 'youtube' | 'tiktok' | 'facebook';
  canonicalUrl: string;
  embedUrl: string | null;
  thumbnailUrl: string | null;
}

/**
 * Strictly parses HTTPS YouTube, TikTok, or Facebook Live URLs for Phase 10 Live Events.
 * Never enables autoplay with sound.
 */
export function parseLiveStreamUrl(rawUrl: string): ParsedLiveStreamLink {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Please enter a valid HTTPS YouTube, TikTok, or Facebook Live link.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Only secure https:// YouTube, TikTok, or Facebook Live links are allowed.');
  }

  const host = parsed.hostname.toLowerCase();

  // 1. YouTube (youtube.com / youtu.be)
  if (
    host === 'youtu.be' ||
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com'
  ) {
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = parsed.pathname.split('/').filter(Boolean)[0] || '';
    } else if (parsed.pathname === '/watch') {
      videoId = parsed.searchParams.get('v') || '';
    } else {
      const parts = parsed.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
        videoId = parts[1];
      }
    }

    if (!videoId || !SAFE_VIDEO_ID_RE.test(videoId) || videoId.length < 6 || videoId.length > 32) {
      throw new Error('Could not detect a valid YouTube Live or video ID from that link.');
    }

    return {
      platform: 'youtube',
      canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=0&mute=1&rel=0`,
      thumbnailUrl: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
    };
  }

  // 2. TikTok (tiktok.com /@handle/video/<id> or /@handle/live)
  if (host === 'tiktok.com' || host === 'www.tiktok.com' || host === 'm.tiktok.com') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    const videoIdx = parts.findIndex((p) => p === 'video');
    const videoId = videoIdx >= 0 ? parts[videoIdx + 1] || '' : '';

    if (videoId && /^\d{6,30}$/.test(videoId)) {
      return {
        platform: 'tiktok',
        canonicalUrl: `https://www.tiktok.com/video/${videoId}`,
        embedUrl: `https://www.tiktok.com/embed/v2/${videoId}`,
        thumbnailUrl: null,
      };
    }

    if (parts.length >= 2 && parts[0].startsWith('@') && parts[1] === 'live') {
      const handle = parts[0].replace(/[^@a-zA-Z0-9_.]/g, '').slice(0, 60);
      return {
        platform: 'tiktok',
        canonicalUrl: `https://www.tiktok.com/${handle}/live`,
        embedUrl: null,
        thumbnailUrl: null,
      };
    }

    throw new Error(
      'Enter a valid TikTok URL (https://www.tiktok.com/@user/live or /video/<id>).'
    );
  }

  // 3. Facebook Live (facebook.com / fb.watch)
  if (
    host === 'facebook.com' ||
    host === 'www.facebook.com' ||
    host === 'm.facebook.com' ||
    host === 'web.facebook.com' ||
    host === 'fb.watch'
  ) {
    const pathClean = parsed.pathname.replace(/\s+/g, '');
    if (pathClean.length < 2) {
      throw new Error('Please paste the full Facebook Live or video URL.');
    }
    const canonicalUrl = `${parsed.origin}${pathClean}${parsed.search}`;
    if (canonicalUrl.length > 480) {
      throw new Error('Facebook URL is too long. Paste a shorter link.');
    }
    return {
      platform: 'facebook',
      canonicalUrl,
      embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
        canonicalUrl
      )}&show_text=false&autoplay=false&mute=true`,
      thumbnailUrl: null,
    };
  }

  throw new Error(
    'Only YouTube (youtube.com / youtu.be), TikTok (tiktok.com), and Facebook Live (facebook.com / fb.watch) HTTPS links are allowed.'
  );
}


