// Count each transport call, before content validation or saving candidates.
// Only request metadata is persisted; prompts, images and credentials stay out.
export function createUsageRequest(request, record, context = {}) {
  return async (endpoint, body, options = {}) => {
    if (options.signal?.aborted) throw new DOMException('已取消', 'AbortError');
    const { usageContext = {}, ...transportOptions } = options;
    const entry = { ...context, ...usageContext, at: new Date().toISOString(), model: body?.model };
    let response;
    try {
      response = await request(endpoint, body, transportOptions);
    } catch (error) {
      record({ ...entry, status: error.name === 'AbortError' ? 'cancelled' : 'error' });
      throw error;
    }
    record({ ...entry, status: 'completed', model: response.model || entry.model,
      tokens: response.usage?.total_tokens });
    return response;
  };
}
