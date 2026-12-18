/**
 * /api/instagram-posts/fetch-meta
 *
 * Server-side Instagram post metadata & thumbnail extractor.
 * Eliminates browser CORS failures by resolving Instagram embed/OpenGraph/media
 * endpoints directly from Cloudflare Pages Functions with strict SSRF guards.
 */

import { successResponse, errorResponse, handleCors } from '../../_shared/responses';

const ALLOWED_IG_HOSTS = new Set([
  'instagram.com',
  'www.instagram.com',
  'm.instagram.com',
  'instagr.am',
  'www.instagr.am',
]);

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 6500;

interface FetchMetaRequestBody {
  url?: string;
}

const isPrivateOrUnsafeHost = (hostname: string): boolean => {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    return true;
  }
  return false;
};

const isAllowedInstagramUrl = (rawUrl: string): URL | null => {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    parsed.protocol = 'https:';
    if (!ALLOWED_IG_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed;
  } catch {
    return null;
  }
};

const decodeHtmlEntities = (input: string): string =>
  input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x2F;/gi, '/')
    .replace(/\\u0026/g, '&')
    .trim();

const extractMetaContent = (html: string, prop: string): string | null => {
  const escaped = prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const forward = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
    'i'
  );
  const reverse = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
    'i'
  );
  const match = html.match(forward) || html.match(reverse);
  return match?.[1] ? decodeHtmlEntities(match[1]) : null;
};

const extractEmbedThumbnail = (html: string): { imageUrl: string | null; caption: string | null } => {
  // Primary: EmbeddedMediaImage or video poster inside /embed/captioned/
  const embeddedImgMatch =
    html.match(/<img[^>]+class=["'][^"']*EmbeddedMediaImage[^"']*["'][^>]+src=["']([^"']+)["']/i) ||
    html.match(/<img[^>]+src=["']([^"']+)["'][^>]+class=["'][^"']*EmbeddedMediaImage[^"']*["']/i) ||
    html.match(/<video[^>]+poster=["']([^"']+)["']/i) ||
    html.match(/"display_url"\s*:\s*"([^"]+)"/i) ||
    html.match(/"thumbnail_src"\s*:\s*"([^"]+)"/i);

  let imageUrl = embeddedImgMatch?.[1] ? decodeHtmlEntities(embeddedImgMatch[1]) : null;
  if (!imageUrl) {
    imageUrl = extractMetaContent(html, 'og:image') || extractMetaContent(html, 'twitter:image');
  }

  // Extract optional caption snippet if present
  const captionMatch = html.match(/<div[^>]+class=["'][^"']*Caption[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  const rawCaption = captionMatch?.[1]
    ? decodeHtmlEntities(captionMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '))
    : null;

  return {
    imageUrl,
    caption: rawCaption && rawCaption.length > 3 ? rawCaption.slice(0, 220) : null,
  };
};

const parseShortcodeAndType = (pathname: string): { shortcode: string | null; postType: 'post' | 'reel' } => {
  const cleanPath = pathname.replace(/\/+$/, '');
  const reelMatch = cleanPath.match(/(?:^|\/)(?:reels?|tv)\/([A-Za-z0-9_-]{5,})/);
  if (reelMatch?.[1]) {
    return { shortcode: reelMatch[1], postType: 'reel' };
  }
  const postMatch = cleanPath.match(/(?:^|\/)p\/([A-Za-z0-9_-]{5,})/);
  if (postMatch?.[1]) {
    return { shortcode: postMatch[1], postType: 'post' };
  }
  return { shortcode: null, postType: 'post' };
};

const arrayBufferToBase64 = (buffer: ArrayBuffer): string => {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
};

const downloadImageAsDataUrl = async (imageUrl: string): Promise<string | null> => {
  let parsed: URL;
  try {
    parsed = new URL(imageUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' || isPrivateOrUnsafeHost(parsed.hostname)) {
    return null;
  }

  const res = await fetch(parsed.toString(), {
    redirect: 'follow',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      Accept: 'image/avif,image/webp,image/apng,image/jpeg,image/*,*/*;q=0.8',
      Referer: 'https://www.instagram.com/',
    },
  });

  if (!res.ok) return null;

  const contentType = (res.headers.get('content-type') || '').toLowerCase().split(';')[0].trim();
  if (!contentType.startsWith('image/') || contentType.includes('svg')) {
    return null;
  }

  const buf = await res.arrayBuffer();
  if (buf.byteLength < 512 || buf.byteLength > MAX_IMAGE_BYTES) {
    return null;
  }

  const base64 = arrayBufferToBase64(buf);
  return `data:${contentType};base64,${base64}`;
};

const resolveShareUrlIfNeeded = async (parsedUrl: URL): Promise<URL> => {
  if (!parsedUrl.pathname.includes('/share/')) {
    return parsedUrl;
  }
  try {
    const res = await fetch(parsedUrl.toString(), {
      method: 'HEAD',
      redirect: 'follow',
      signal: AbortSignal.timeout(4000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
      },
    });
    const redirected = isAllowedInstagramUrl(res.url);
    return redirected || parsedUrl;
  } catch {
    return parsedUrl;
  }
};

export const onRequestOptions: PagesFunction = async () => handleCors();

export const onRequestPost: PagesFunction = async (context) => {
  try {
    const body = (await context.request.json().catch(() => null)) as FetchMetaRequestBody | null;
    const rawUrl = body?.url?.trim() || '';
    const initialUrl = isAllowedInstagramUrl(rawUrl);

    if (!initialUrl) {
      return errorResponse('Please enter a valid Instagram post or reel URL (instagram.com).', 'INVALID_INSTAGRAM_URL', 400);
    }

    const resolvedUrl = await resolveShareUrlIfNeeded(initialUrl);
    const { shortcode, postType } = parseShortcodeAndType(resolvedUrl.pathname);

    if (!shortcode) {
      return successResponse({
        resolved: false,
        reason: 'unsupported_path',
        postType,
        shortcode: null,
        message: 'Could not detect an Instagram post/reel ID in this URL. Please check the link or upload a thumbnail below.',
      });
    }

    const kindSegment = postType === 'reel' ? 'reel' : 'p';
    let title: string | null = null;
    let description: string | null = null;
    let thumbnailDataUrl: string | null = null;
    let strategy = 'none';

    // Strategy 1: Public Instagram /embed/captioned/ endpoint (works reliably without login on public posts/reels)
    try {
      const embedRes = await fetch(`https://www.instagram.com/${kindSegment}/${shortcode}/embed/captioned/`, {
        redirect: 'follow',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
      if (embedRes.ok) {
        const html = await embedRes.text();
        const extracted = extractEmbedThumbnail(html);
        if (extracted.caption) description = extracted.caption;
        if (extracted.imageUrl) {
          thumbnailDataUrl = await downloadImageAsDataUrl(extracted.imageUrl);
          if (thumbnailDataUrl) strategy = 'embed';
        }
      }
    } catch {
      // Fall through to next strategy
    }

    // Strategy 2: OpenGraph tags via social preview crawler UA
    if (!thumbnailDataUrl) {
      try {
        const ogRes = await fetch(`https://www.instagram.com/${kindSegment}/${shortcode}/`, {
          redirect: 'follow',
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          headers: {
            'User-Agent': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
          },
        });
        if (ogRes.ok) {
          const html = await ogRes.text();
          title = extractMetaContent(html, 'og:title');
          if (!description) description = extractMetaContent(html, 'og:description');
          const ogImg = extractMetaContent(html, 'og:image') || extractMetaContent(html, 'twitter:image');
          if (ogImg) {
            thumbnailDataUrl = await downloadImageAsDataUrl(ogImg);
            if (thumbnailDataUrl) strategy = 'opengraph';
          }
        }
      } catch {
        // Fall through to next strategy
      }
    }

    // Strategy 3: Direct /media/?size=l endpoint
    if (!thumbnailDataUrl) {
      try {
        thumbnailDataUrl = await downloadImageAsDataUrl(`https://www.instagram.com/p/${shortcode}/media/?size=l`);
        if (thumbnailDataUrl) strategy = 'media_redirect';
      } catch {
        // Handled below
      }
    }

    if (!thumbnailDataUrl) {
      return successResponse({
        resolved: false,
        reason: 'instagram_restricted',
        shortcode,
        postType,
        title,
        description,
        message: 'Instagram restricted automated preview for this link (login-gated reel or private account). Upload or paste the thumbnail image below.',
      });
    }

    return successResponse({
      resolved: true,
      shortcode,
      postType,
      thumbnailDataUrl,
      title: title || null,
      description: description || null,
      strategy,
    });
  } catch (err: any) {
    console.error('POST /api/instagram-posts/fetch-meta error:', err);
    return errorResponse(err?.message || 'Failed to inspect Instagram link.', 'FETCH_META_ERROR', 500);
  }
};
