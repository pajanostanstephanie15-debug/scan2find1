// Optional cloud OCR (Google Cloud Vision). Without a key, the browser reads the image itself with Tesseract.js (free, nothing leaves the device).
// Enable with:  OCR_PROVIDER=google  GOOGLE_VISION_KEY=...
const IMG = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;

const cloudOcrEnabled = () => process.env.OCR_PROVIDER === 'google' && !!process.env.GOOGLE_VISION_KEY;

async function ocrImage(dataUrl) {
  const m = IMG.exec(String(dataUrl || ''));
  if (!m) throw new Error('Upload a JPG, PNG or WebP photo of the teacher load.');
  const r = await fetch(`https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(process.env.GOOGLE_VISION_KEY)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests: [{ image: { content: m[1] }, features: [{ type: 'DOCUMENT_TEXT_DETECTION' }] }] })
  });
  if (!r.ok) throw new Error(`Cloud OCR failed (${r.status}).`);
  const j = await r.json();
  return (j.responses && j.responses[0] && j.responses[0].fullTextAnnotation && j.responses[0].fullTextAnnotation.text) || '';
}
module.exports = { cloudOcrEnabled, ocrImage };
