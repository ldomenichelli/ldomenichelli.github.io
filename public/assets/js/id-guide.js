import { ID_COMPARISONS } from './id-algorithms.js';

// Match accented surnames, subscripts and common spellings of method names.
const normalise = text => text.normalize('NFKD').replace(/\p{Mark}/gu, '')
  .toLowerCase().replace(/neighbour/g, 'neighbor').replace(/[^a-z0-9]+/g, ' ').trim();

export function initGuide(guide) {
  const search = guide.querySelector('#id-guide-search');
  const liveOnly = guide.querySelector('#id-guide-live');
  const count = guide.querySelector('#id-guide-count');
  const reset = guide.querySelector('[data-guide-reset]');
  const labMethods = new Map(ID_COMPARISONS.map(entry => [entry.fragment, entry]));
  const badges = new Map();
  const groups = Array.from(guide.querySelectorAll('details'), group => {
    const title = group.querySelector('summary span').textContent;
    const rows = Array.from(group.querySelectorAll('tbody tr:not(.id-derivation)'), row => {
      const entry = labMethods.get(row.id);
      const text = normalise([title, entry?.label, ...Array.from(row.cells, cell => cell.textContent)].join(' '));
      if (entry) {
        const badge = document.createElement('span');
        badge.className = 'id-guide-value';
        badge.hidden = true;
        row.cells[0].append(badge);
        badges.set(entry.key, badge);
      }
      return { row, text, entry };
    });
    return { group, rows, total: group.querySelector('.id-guide-total') };
  });

  document.addEventListener('idlab:updated', event => {
    for (const [key, badge] of badges) {
      const value = event.detail.values[key];
      badge.textContent = 'Lab · ' + (Number.isFinite(value) ? value.toFixed(2) : '—');
      badge.hidden = false;
    }
  });

  let previouslyOpen;
  function filter() {
    const query = normalise(search.value);
    const words = query.split(' ');
    const active = query.length > 0 || liveOnly.checked;
    if (active && !previouslyOpen) previouslyOpen = new Set(groups.filter(({ group }) => group.open));
    let matches = 0;
    for (const family of groups) {
      const { group, rows, total } = family;
      let visible = 0;
      for (const { row, text, entry } of rows) {
        row.hidden = (liveOnly.checked && !entry) || !words.every(word => text.includes(word));
        if (!row.hidden) visible++;
      }
      total.textContent = visible;
      matches += visible;
      group.hidden = visible === 0;
      if (active) group.open = visible > 0;
      else if (previouslyOpen) group.open = previouslyOpen.has(family);
    }
    if (!active) previouslyOpen = null;
    count.textContent = matches ? matches + (matches === 1 ? ' entry' : ' entries') : 'No matches';
    reset.disabled = !search.value && !liveOnly.checked;
  }

  function clear() {
    search.value = '';
    liveOnly.checked = false;
    filter();
  }
  search.addEventListener('input', filter);
  liveOnly.addEventListener('change', filter);
  reset.addEventListener('click', () => { clear(); search.focus(); });
  guide.querySelector('.id-guide-tools').hidden = false;
  filter();

  // Keep the method name in view when opening a derivation below its row.
  function revealTarget() {
    const target = document.getElementById(location.hash.slice(1));
    if (!target) return;
    const row = target.matches('.id-derivation') ? target.previousElementSibling : target;
    if (guide.contains(row)) {
      if (row.closest('[hidden]')) clear();
      const family = row.closest('details');
      if (family) family.open = true;
    }
    row.scrollIntoView({ behavior: 'instant', block: 'start' });
  }
  window.addEventListener('hashchange', revealTarget);
  // Selecting the same result after a search does not fire hashchange.
  document.addEventListener('click', event => {
    const link = event.target.closest('[data-method-results] a');
    if (link?.href === location.href && location.hash && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      revealTarget();
    }
  });
  return revealTarget;
}
