/** "1 day", "3 days", "2 tries": nobody should read "day(s)". */
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** At most n letters, without line ends of other systems and without what JSON cannot show. */
export const cut = (t, n) => { const s = String(t ?? '').replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim(); return s.length > n ? `${s.slice(0, n)}\u2026` : s; };
