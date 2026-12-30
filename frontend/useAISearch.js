import { useEffect, useRef, useState } from 'react';
import { catalogFor } from './searchCatalog.cjs';
import { searchTagCatalog } from './aiSearch';
import { native, importAIRequest } from './store';

export function useAISearch(data, filter, setFilter) {
  const [status, setStatus] = useState({}), [retry, setRetry] = useState(0);
  const current = useRef({ filter, setFilter });
  current.current = { filter, setFilter };
  const query = String(filter.query || '').trim(), enabled = !!filter.aiSearch;
  const catalogJSON = JSON.stringify(catalogFor(data.questions));
  const { endpoint, model, apiRevision } = data.settings;
  useEffect(() => {
    if (!enabled || !query) { setStatus({}); return; }
    const controller = new AbortController();
    setStatus({ busy: true, message: '正在匹配标签…' });
    // Invalidate an earlier result immediately, including when the catalog or API changes.
    current.current.setFilter({ ...current.current.filter, aiMatch: null });
    const timer = setTimeout(async () => {
      try {
        if (!endpoint || !model || !native()?.apiRequest || native()?.hasKey?.() !== 'yes')
          throw Error('请先在设置中配置 AI 接口、模型和 API Key，或关闭 AI 搜索');
        const criteria = await searchTagCatalog({ query, catalog: JSON.parse(catalogJSON),
          settings: { endpoint, model }, signal: controller.signal,
          request: importAIRequest({ mode: 'AI 搜索', phase: '语义标签匹配' }) });
        if (controller.signal.aborted) return;
        current.current.setFilter({ ...current.current.filter, aiMatch: { query, criteria } });
        const labels = Object.values(criteria).flat();
        setStatus({ message: labels.length ? `匹配标签：${labels.join('、')}` : '标签库中没有找到符合描述的标签，可换个说法或关闭 AI 搜索。' });
      } catch (e) {
        if (!controller.signal.aborted) setStatus({ error: true, message: e.message });
      }
    }, 650);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, enabled, catalogJSON, endpoint, model, apiRevision, retry, filter.aiSearchNonce]);
  return { ...status, retry: () => setRetry(n => n + 1) };
}
