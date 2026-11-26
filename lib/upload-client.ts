'use client';

// Turning a picked file into an upload the server will accept: PDFs and images up to 3 MB.
// Large photos and screenshots are scaled down in the browser first (longest side 2,400 px, JPEG),
// which keeps chart labels readable and the request small.

import { MAX_UPLOAD_BYTES, UPLOAD_TYPES, type Upload } from './run-types';

const MAX_SIDE = 2400;

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function shrinkImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff'; // transparent PNGs become white, not black, as JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const q of [0.9, 0.8, 0.7]) {
    const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', q));
    if (blob && blob.size <= MAX_UPLOAD_BYTES) return blob;
  }
  throw new Error('too big');
}

/** Read a picked file into an Upload, or return a plain-English reason it can't be used. */
export async function readUpload(file: File): Promise<Upload | string> {
  const type = file.type === 'image/jpg' ? 'image/jpeg' : file.type;
  const isPdf = type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const isImage = (UPLOAD_TYPES as readonly string[]).includes(type) && type.startsWith('image/');
  if (!isPdf && !isImage) return `“${file.name}” isn’t a PDF or an image (PNG, JPEG, WebP or GIF).`;
  if (isPdf) {
    if (file.size > MAX_UPLOAD_BYTES) return `“${file.name}” is ${(file.size / 1048576).toFixed(1)} MB; PDFs need to be under 3 MB. Try saving just the pages you need.`;
    return { name: file.name.slice(0, 120), mediaType: 'application/pdf', data: toBase64(await file.arrayBuffer()) };
  }
  try {
    let big = file.size > MAX_UPLOAD_BYTES;
    if (!big) {
      const bm = await createImageBitmap(file);
      big = Math.max(bm.width, bm.height) > MAX_SIDE;
      bm.close();
    }
    if (!big) return { name: file.name.slice(0, 120), mediaType: type as Upload['mediaType'], data: toBase64(await file.arrayBuffer()) };
    const blob = await shrinkImage(file);
    return { name: file.name.replace(/\.\w+$/, '').slice(0, 115) + '.jpg', mediaType: 'image/jpeg', data: toBase64(await blob.arrayBuffer()) };
  } catch {
    return `“${file.name}” couldn’t be read as an image.`;
  }
}

export const uploadSize = (u: Upload) => Math.round((u.data.length * 3) / 4);
