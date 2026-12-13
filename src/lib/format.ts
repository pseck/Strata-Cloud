import type { Timestamp } from 'firebase/firestore';
import type { FileCategory, RetentionPolicy } from '../types/cloud';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const base = 1000;
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(base)), units.length - 1);
  const val = bytes / Math.pow(base, idx);
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val >= 10 ? val.toFixed(1) : val.toFixed(2)} ${units[idx]}`;
}

export function formatAvailableGb(usedBytes: number, quotaBytes: number): string {
  const remainingGb = Math.max(0, (quotaBytes - usedBytes) / 1_000_000_000);
  if (remainingGb >= 999_999.99) {
    return '1,000,000 GB';
  }
  return `${remainingGb.toLocaleString('en-US', { maximumFractionDigits: 2 })} GB`;
}

export function formatTimestamp(ts: Timestamp | null | undefined): string {
  if (!ts) return 'Just now';
  try {
    const date = ts.toDate();
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return 'Just now';
  }
}

export function formatFullTimestamp(ts: Timestamp | null | undefined): string {
  if (!ts) return 'Just now';
  try {
    const date = ts.toDate();
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return 'Just now';
  }
}

export function categorizeFile(name: string, mimeType: string): FileCategory {
  const lowerMime = (mimeType || '').toLowerCase();
  const ext = name.includes('.') ? name.split('.').pop()?.toLowerCase() ?? '' : '';

  if (lowerMime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'bmp'].includes(ext)) {
    return 'image';
  }
  if (lowerMime.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv', 'avi'].includes(ext)) {
    return 'video';
  }
  if (lowerMime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac'].includes(ext)) {
    return 'audio';
  }
  if (['zip', 'tar', 'gz', '7z', 'rar', 'bz2', 'xz'].includes(ext) || lowerMime.includes('zip') || lowerMime.includes('tar')) {
    return 'archive';
  }
  if (
    ['ts', 'tsx', 'js', 'jsx', 'py', 'go', 'rs', 'java', 'c', 'cpp', 'h', 'css', 'html', 'json', 'yaml', 'yml', 'toml', 'sql', 'sh'].includes(ext) ||
    lowerMime.includes('json') ||
    lowerMime.includes('javascript')
  ) {
    return 'code';
  }
  if (
    lowerMime.startsWith('text/') ||
    lowerMime === 'application/pdf' ||
    ['pdf', 'doc', 'docx', 'txt', 'md', 'markdown', 'csv', 'rtf', 'xls', 'xlsx', 'ppt', 'pptx'].includes(ext)
  ) {
    return 'document';
  }
  return 'other';
}

export function detectDeviceOrigin(): string {
  if (typeof navigator === 'undefined') return 'Web Device';
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return 'iPhone Web';
  if (/iPad/i.test(ua)) return 'iPad Web';
  if (/Android/i.test(ua)) return 'Android Web';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'macOS Web';
  if (/Windows/i.test(ua)) return 'Windows Web';
  if (/Linux/i.test(ua)) return 'Linux Web';
  return 'Web Device';
}

export function isPreviewableText(file: { mimeType: string; name: string; category: FileCategory }): boolean {
  if (file.category === 'code') return true;
  if (file.mimeType.startsWith('text/')) return true;
  const ext = file.name.includes('.') ? file.name.split('.').pop()?.toLowerCase() ?? '' : '';
  return ['txt', 'md', 'markdown', 'csv', 'json', 'xml', 'log', 'env', 'ini', 'yaml', 'yml'].includes(ext);
}

export function retentionLabel(policy: RetentionPolicy): string {
  switch (policy) {
    case 'indefinite':
      return 'Indefinite';
    case '30d':
      return '30-Day Archive';
    case '1y':
      return '1-Year Archive';
    case 'hold':
      return 'Legal Hold';
  }
}

export function generateSafeId(prefix: string): string {
  const bytes = new Uint8Array(10);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}
