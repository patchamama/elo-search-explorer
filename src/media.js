// Audio and video in the repository. The stream URL comes from the Indexserver with each document, so the page can
// ask for the bytes itself and hand them to the browser's own player.
import { EndpointError, basicToken, eloBase } from './elo.js';

export const AUDIO_EXTENSIONS = ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac', 'opus', 'wma'];
export const VIDEO_EXTENSIONS = ['mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v', 'ogv', 'wmv', 'mpg', 'mpeg'];

const TYPES = {
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac',
  flac: 'audio/flac', opus: 'audio/ogg', wma: 'audio/x-ms-wma',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska', avi: 'video/x-msvideo',
  m4v: 'video/mp4', ogv: 'video/ogg', wmv: 'video/x-ms-wmv', mpg: 'video/mpeg', mpeg: 'video/mpeg',
};

const clean = (ext) => String(ext ?? '').toLowerCase().replace(/^\./, '');

// 'audio', 'video' or '' for anything else.
export function kindOf(ext) {
  const suffix = clean(ext);
  if (AUDIO_EXTENSIONS.includes(suffix)) return 'audio';
  if (VIDEO_EXTENSIONS.includes(suffix)) return 'video';
  return '';
}

export const mimeOf = (ext) => TYPES[clean(ext)] ?? 'application/octet-stream';

// The query the page runs to list one kind, in the syntax the explorer already uses.
export function mediaQuery(kind) {
  const list = kind === 'audio' ? AUDIO_EXTENSIONS : VIDEO_EXTENSIONS;
  return `elo_ext:(${list.slice(0, 6).join(' OR ')})`;
}

// A hit is playable when its extension is one of these and the Indexserver gave a stream URL for it.
export const playable = (document) => Boolean(kindOf(document?.ext)) && Boolean(document?.streamUrl);

export function isForeignHost(issuedUrl, base) {
  try {
    return new URL(String(issuedUrl), `${base}/`).origin !== new URL(`${base}/`).origin;
  } catch {
    return true;
  }
}

// The bytes of one document, with the credentials of its source. The player gets a Blob URL: it never sees them.
export async function mediaSource(source, document, { fetchImpl = (...args) => fetch(...args) } = {}) {
  const issued = document?.streamUrl;
  if (!issued) throw new Error('The Indexserver returned no stream URL for this document');
  const base = eloBase(source.url);
  if (isForeignHost(issued, base)) throw new Error('Refusing to send credentials to another host');
  const target = new URL(String(issued), `${base}/`).href;
  let response;
  try {
    response = await fetchImpl(target, { headers: source.user ? { authorization: `Basic ${basicToken(source.user, source.password)}` } : {} });
  } catch (error) {
    throw new EndpointError('unreachable', `the stream could not be read: ${error.message}`);
  }
  if (!response.ok) throw new EndpointError('refused', `the stream answered HTTP ${response.status}`);
  const blob = await response.blob();
  return { url: URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: mimeOf(document.ext) })), kind: kindOf(document.ext), type: mimeOf(document.ext), size: blob.size };
}
