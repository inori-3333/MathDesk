// Copy the source, never the rendered MathJax DOM: this preserves LaTeX and
// all options even when the card only displays a shortened preview.
export function questionCopyText(question) {
  return String(question.stem || '').replace(/^\s*检索摘要[（(]完整条件与选项见原图[）)]\s*[：:]\s*/, '').trim();
}

export async function copyQuestionText(text) {
  if (!text.trim()) throw new Error('此题暂无可复制的文字');
  if (window.Native?.copyText) {
    if (window.Native.copyText(text) !== 'ok') throw new Error('复制失败，请重试');
  } else {
    await navigator.clipboard.writeText(text);
  }
}

export function installQuestionCopy(notify) {
  let pending = null, suppressClick = null;
  const cancel = () => {
    if (pending) clearTimeout(pending.timer);
    pending = null;
  };
  const cardAt = target => {
    const card = target.closest?.('[data-copy-question]');
    if (!card) return null;
    const control = target.closest('button, a, input, textarea, select, label, [role="button"], [role="checkbox"], [contenteditable="true"], .batch-checkbox');
    return control && !control.matches('.question-title, .question-diagram, .question-image-scroll') ? null : card;
  };
  const down = event => {
    cancel();
    suppressClick = null;
    if (!event.isPrimary || event.button !== 0) return;
    const card = cardAt(event.target);
    if (!card) return;
    const press = { card, id: event.pointerId, x: event.clientX, y: event.clientY };
    press.timer = setTimeout(async () => {
      pending = null;
      if (!card.isConnected) return;
      suppressClick = card;
      try {
        await copyQuestionText(card.getAttribute('data-copy-question'));
        notify('已成功复制');
      } catch (error) {
        notify(error.message === '此题暂无可复制的文字' ? error.message : '复制失败，请重试');
      }
    }, 550);
    pending = press;
  };
  const move = event => {
    if (pending && event.pointerId === pending.id &&
        Math.hypot(event.clientX - pending.x, event.clientY - pending.y) > 10) cancel();
  };
  const click = event => {
    if (suppressClick?.contains(event.target)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      suppressClick = null;
    }
  };
  const context = event => { if (cardAt(event.target)) event.preventDefault(); };
  // Capturing window listeners also receive input blur when a card takes focus.
  // Only leaving the window should cancel a press.
  const blur = event => { if (event.target === window) cancel(); };
  const listeners = [
    [document, 'pointerdown', down], [document, 'pointermove', move],
    [document, 'pointerup', cancel], [document, 'pointercancel', cancel],
    [document, 'scroll', cancel], [document, 'visibilitychange', cancel],
    [window, 'blur', blur], [document, 'click', click], [document, 'contextmenu', context],
  ];
  for (const [target, type, handler] of listeners) target.addEventListener(type, handler, true);
  return () => {
    cancel();
    for (const [target, type, handler] of listeners) target.removeEventListener(type, handler, true);
  };
}
