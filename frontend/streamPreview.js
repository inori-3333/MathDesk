// Read completed or still-open top-level JSON strings without parsing unfinished JSON.
// Escape sequences split between chunks stay invisible until complete.
export function previewFields(raw = '') {
  const fields = [];
  const labels = { title: '题目', stem: '题干', answer: '答案', solution: '解析', analysis: '解析', uncertainty: '待确认' };
  let depth = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '{' || raw[i] === '[') { depth++; continue; }
    if (raw[i] === '}' || raw[i] === ']') { depth--; continue; }
    if (raw[i] !== '"') continue;
    const read = start => {
      let value = '', j = start + 1;
      for (; j < raw.length; j++) {
        if (raw[j] === '"') return { value, end: j, closed: true };
        if (raw[j] !== '\\') { value += raw[j]; continue; }
        if (j + 1 >= raw.length) break;
        const count = raw[j + 1] === 'u' ? 6 : 2;
        if (j + count > raw.length) break;
        try { value += JSON.parse('"' + raw.slice(j, j + count) + '"'); } catch { break; }
        j += count - 1;
      }
      return { value, end: raw.length, closed: false };
    };
    const key = read(i); i = key.end;
    if (depth !== 1 || !key.closed || !labels[key.value]) continue;
    let next = i + 1;
    while (/\s/.test(raw[next] || '') && next < raw.length) next++;
    if (raw[next++] !== ':') continue;
    while (/\s/.test(raw[next] || '') && next < raw.length) next++;
    if (raw[next] !== '"') continue;
    const value = read(next); i = value.end;
    if (value.value) fields.push({ key: key.value, label: labels[key.value], text: value.value });
  }
  return fields;
}

export const stageLabels = {
  preparing: '正在准备请求', connecting: '正在连接 AI 服务', uploading: '正在发送题目',
  waiting: '题目已发送，等待 AI 开始返回', thinking: '已收到模型处理信号，等待正文',
  streaming: '正在接收 AI 内容', buffered: '服务未流式返回，正在等待完整结果',
  recognize: '正在识别题目…', repair: '正在自动修正', invalid: '返回未通过校验，将自动修正',
  validating: '正在校验返回内容', saving: '校验通过，正在保存题目',
  done: '已完成，候选已保存', cancelled: '已停止，未保存本次结果', error: '处理未完成',
};
