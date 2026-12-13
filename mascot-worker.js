import { createStudio } from './mascot-studio.js';

let studio = null;
let studioKey = '';
let studioSize = 0;

self.addEventListener('message', event => {
  const message = event.data;
  if (message?.type !== 'render' || typeof message.id !== 'number') return;
  try {
    if (!studio || message.key !== studioKey || message.size !== studioSize) {
      studio?.dispose?.();
      studio = createStudio(message.key, message.size);
      studioKey = message.key;
      studioSize = message.size;
    }
    const pixels = studio.render(message);
    if (!(pixels instanceof Uint8ClampedArray) || pixels.length !== studioSize * studioSize * 4) {
      throw new TypeError('The studio returned an invalid RGBA frame.');
    }
    const buffer = pixels.buffer;
    const fullBuffer = pixels.byteOffset === 0 && pixels.byteLength === buffer.byteLength;
    const transferable = fullBuffer
      ? pixels
      : new Uint8ClampedArray(buffer.slice(pixels.byteOffset, pixels.byteOffset + pixels.byteLength));
    self.postMessage({
      type: 'frame',
      id: message.id,
      key: studioKey,
      size: studioSize,
      pixels: transferable
    }, [transferable.buffer]);
  } catch (error) {
    self.postMessage({ type: 'error', id: message.id, key: message.key, message: error?.message || 'render failed' });
  }
});
