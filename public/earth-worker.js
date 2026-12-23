// The planet's own thread: earth.js sends a camera for every frame, this draws it. See earth-gl.js.
import { makeRenderer } from '/earth-gl.js';

let canvas = null; let draw = null;
onmessage = async ({ data }) => {
  if (data.canvas) {
    canvas = data.canvas;
    try { draw = await makeRenderer(canvas); postMessage({ ready: true }); } catch (e) { postMessage({ error: e.message }); }
    return;
  }
  if (!draw) return;
  if (data.still && draw(data.still)) { // a picture of the opening view, shown while the graphics card wakes up next time
    const shot = canvas.convertToBlob({ type: 'image/webp', quality: 0.82 }); // copies the canvas now, encodes later
    shot.then((b) => postMessage({ still: new FileReaderSync().readAsDataURL(b), sign: data.sign })).catch(() => {});
  }
  draw(data.frame);
  postMessage({ drawn: true });
};
