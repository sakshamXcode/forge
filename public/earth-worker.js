// The planet's own thread: earth.js sends a camera for every frame, this draws it. See earth-gl.js.
import { makeRenderer } from '/earth-gl.js';

let canvas = null; let earth = null;
onmessage = async ({ data }) => {
  if (data.canvas) {
    canvas = data.canvas;
    try { earth = await makeRenderer(canvas); postMessage({ ready: true }); } catch (e) { postMessage({ error: e.message }); }
    return;
  }
  if (!earth) return;
  if (data.stops) { earth.chart(data.stops); return; }
  if (data.still && earth.draw(data.still)) { // a picture of the opening view, shown while the graphics card wakes up next time
    const shot = canvas.convertToBlob({ type: 'image/webp', quality: 0.82 }); // copies the canvas now, encodes later
    shot.then((b) => postMessage({ still: new FileReaderSync().readAsDataURL(b), sign: data.sign, name: data.name })).catch(() => {});
  }
  earth.draw(data.frame);
  postMessage({ drawn: true });
};
