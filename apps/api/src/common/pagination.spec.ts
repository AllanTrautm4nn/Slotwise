import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  resolvePage,
  toPage,
} from './pagination.js';

describe('resolvePage', () => {
  it('uses defaults when nothing is given', () => {
    expect(resolvePage()).toEqual({
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
      skip: 0,
      take: DEFAULT_PAGE_SIZE,
    });
  });

  it('computes the offset for later pages', () => {
    expect(resolvePage({ page: 3, pageSize: 10 })).toMatchObject({
      skip: 20,
      take: 10,
    });
  });

  it('caps the page size', () => {
    expect(resolvePage({ pageSize: 10_000 }).take).toBe(MAX_PAGE_SIZE);
  });

  it.each([0, -1, 1.5, Number.NaN])('falls back on invalid input %s', (n) => {
    expect(resolvePage({ page: n, pageSize: n })).toMatchObject({
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
    });
  });
});

describe('toPage', () => {
  it('reports the total number of pages', () => {
    const page = toPage(['a', 'b'], 41, resolvePage({ page: 1, pageSize: 20 }));
    expect(page).toEqual({
      items: ['a', 'b'],
      page: 1,
      pageSize: 20,
      total: 41,
      totalPages: 3,
    });
  });
});
