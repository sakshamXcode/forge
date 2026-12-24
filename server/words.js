/** "1 day", "3 days", "2 tries": nobody should read "day(s)". */
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
