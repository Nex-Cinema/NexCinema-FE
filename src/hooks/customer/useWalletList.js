import { useCallback, useEffect, useRef, useState } from 'react';

const empty = { items: [], loading: true, error: '', next: null };

/** Tickets and refunds load independently so a stalled history service cannot block admission. */
export default function useWalletList(request, key, id, failure) {
  const generation = useRef(0);
  const [list, setList] = useState(empty);

  const load = useCallback(async (page = 1) => {
    const current = ++generation.current;
    setList(prev => page === 1 ? empty : { ...prev, loading: true, error: '' });
    try {
      const { data, pagination } = await request({ page, limit: 100 });
      if (current !== generation.current) return;
      setList(prev => {
        const entries = [...prev.items, ...data];
        return {
          items: [...new Map(entries.map(item => [item[id], item])).values()],
          loading: false, error: '', next: pagination?.totalPages > page ? page + 1 : null,
        };
      });
    } catch {
      if (current === generation.current) setList(prev => ({ ...prev, error: failure, loading: false }));
    }
  }, [request, id, failure]);

  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => { clearTimeout(timer); generation.current += 1; };
  }, [key, load]);

  return { ...list, reload: load, more: () => load(list.next ?? 1) };
}
