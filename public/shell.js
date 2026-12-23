// Loaded in <head> with blocking="render": the menu and the Mentor bar exist before the first paint, so moving between pages
// changes only the content while the menu, the bar and the planet stay where they are.
import { buildShell, cachedState } from '/app.js';
import { mountMentor } from '/mentor.js';

buildShell(location.pathname === '/admin' ? '/settings' : location.pathname);
const known = cachedState();
if (known) {
  mountMentor(known);
  if (['/', '/plan'].includes(location.pathname)) import('/journey.js').then((m) => m.startJourney(known));
}
