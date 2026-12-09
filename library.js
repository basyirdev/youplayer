// Library (history / favorit / queue) + batas Free vs Pro. Murni, dites di test.js.
const LIMITS = {
  free: { favorites: 5, history: 10, queue: 0 },
  pro: { favorites: Infinity, history: 200, queue: 100 },
};
const lim = (pro) => (pro ? LIMITS.pro : LIMITS.free);

class LimitError extends Error {
  constructor(msg) { super(msg); this.limit = true; }
}

const empty = () => ({ history: [], favorites: [], queue: [], index: -1 });

function addHistory(lib, item, pro) {
  lib.history = [item, ...lib.history.filter((x) => x.id !== item.id)].slice(0, lim(pro).history);
}

function toggleFav(lib, item, pro) {
  const i = lib.favorites.findIndex((x) => x.id === item.id);
  if (i >= 0) return void lib.favorites.splice(i, 1);
  if (lib.favorites.length >= lim(pro).favorites)
    throw new LimitError(`Favorit lebih dari ${lim(pro).favorites}`);
  lib.favorites.push(item);
}

function enqueue(lib, item, pro) {
  if (lib.queue.length >= lim(pro).queue) throw new LimitError('Queue');
  lib.queue.push(item);
}

function dequeue(lib, i) {
  if (i < 0 || i >= lib.queue.length) return;
  lib.queue.splice(i, 1);
  if (i < lib.index || lib.index >= lib.queue.length) lib.index--;
}

// Geser posisi queue; null kalau sudah di ujung.
function step(lib, d) {
  const n = lib.index + d;
  if (n < 0 || n >= lib.queue.length) return null;
  lib.index = n;
  return lib.queue[n];
}

module.exports = { LIMITS, lim, LimitError, empty, addHistory, toggleFav, enqueue, dequeue, step };
