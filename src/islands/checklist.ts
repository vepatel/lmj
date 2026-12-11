// Checklist ticks, saved on this device only, with a clear button.
import { store } from './common.ts';

for (const list of document.querySelectorAll<HTMLElement>('[data-checklist]')) {
  const key = 'lmj-check-' + list.dataset.checklist;
  const boxes = [...list.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
  const count = document.getElementById(list.dataset.count || '');
  const clear = document.getElementById(list.dataset.clear || '') as HTMLButtonElement | null;
  const saved = store.get<string[]>(key) ?? [];

  const update = () => {
    const done = boxes.filter((b) => b.checked).length;
    if (count) count.textContent = `${done} of ${boxes.length} done`;
    if (clear) clear.hidden = done === 0;
  };
  for (const b of boxes) {
    b.checked = saved.includes(b.value);
    b.addEventListener('change', () => {
      store.set(key, boxes.filter((x) => x.checked).map((x) => x.value));
      update();
    });
  }
  clear?.addEventListener('click', () => {
    for (const b of boxes) b.checked = false;
    store.remove(key);
    update();
  });
  update();
}
