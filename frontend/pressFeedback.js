const controls = 'button, a[href], [role="button"], summary, .semi-tabs-tab, .semi-dropdown-item, .semi-select-option, .semi-checkbox, .semi-radio, .preview-toggle, .batch-checkbox';
const unavailable = ':disabled, [aria-disabled="true"], [aria-busy="true"], .semi-button-disabled, .semi-button-loading, .semi-checkbox-disabled, .semi-radio-disabled, .semi-tabs-tab-disabled, .semi-dropdown-item-disabled, .semi-select-option-disabled';

// Pointer events give touchscreens immediate feedback without intercepting scrolling
// or changing click, keyboard, selection, or drag-and-drop behavior.
export function installPressFeedback() {
  let pressed = null;
  const clear = () => {
    pressed?.element.removeAttribute('data-pressed');
    pressed?.card?.removeAttribute('data-card-pressed');
    pressed = null;
  };
  const down = (event) => {
    clear();
    if (!event.isPrimary || event.button !== 0) return;
    const element = event.target.closest?.(controls);
    if (!element || element.closest(unavailable)) return;
    const card = element.matches('.question-title') ? element.closest('.question-card') : null;
    pressed = { element, card, id: event.pointerId, x: event.clientX, y: event.clientY };
    element.setAttribute('data-pressed', 'true');
    card?.setAttribute('data-card-pressed', 'true');
  };
  const move = (event) => {
    if (pressed && event.pointerId === pressed.id &&
        Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 8) clear();
  };
  const end = (event) => {
    if (pressed && event.pointerId === pressed.id) clear();
  };
  const listeners = [
    [document, 'pointerdown', down], [document, 'pointermove', move],
    [document, 'pointerup', end], [document, 'pointercancel', end],
    [document, 'scroll', clear], [document, 'visibilitychange', clear],
    [window, 'blur', clear],
  ];
  for (const [target, type, handler] of listeners) target.addEventListener(type, handler, { capture: true, passive: true });
  return () => {
    clear();
    for (const [target, type, handler] of listeners) target.removeEventListener(type, handler, true);
  };
}
