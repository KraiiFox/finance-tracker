/** Reading photos and PDFs in the browser before they are uploaded. */

export function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Shrink photos before upload: smaller request, fewer AI tokens, still readable */
export async function imageToJpegBase64(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("This image format can't be opened here. Use JPG, PNG or WebP."));
      el.src = url;
    });
    const scale = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not process image'))), 'image/jpeg', 0.85));
    return toBase64(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A photo (shrunk) or PDF (as is), ready to store as a receipt */
export async function fileForUpload(file: File): Promise<{ name: string; data: string }> {
  if (file.size > 10 * 1024 * 1024) throw new Error('That file is over 10 MB.');
  if (file.type.startsWith('image/')) return { name: file.name, data: await imageToJpegBase64(file) };
  return { name: file.name, data: toBase64(await file.arrayBuffer()) };
}
