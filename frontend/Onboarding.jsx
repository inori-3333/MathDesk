import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Follows the Settings form from top to bottom: key, address, model, then test.
export const tutorialSteps = [
  ['.onboarding-api [data-tour="api-key-link"]', '先在 DeepSeek 开放平台创建 API Key 并复制。', 'read'],
  ['.onboarding-api [data-tour="api-endpoint"]', 'Base URL 填写 https://api.deepseek.com', 'input'],
  ['.onboarding-api [data-tour="api-key"]', '粘贴 API Key（练习可任意填写，不会保存）。', 'input'],
  ['.onboarding-api [data-tour="api-models"]', '点击「获取模型列表」。'],
  ['.onboarding-api [data-tour="api-model"]', '在列表中选择 deepseek-flash。', 'select', '.tutorial-model-options'],
  ['.onboarding-api [data-tour="api-test"]', '点击「保存并测试连接」完成配置。'],
];

const visible = element => element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden';
const focusables = element => element
  ? [element, ...element.querySelectorAll('button, input, [tabindex]')]
    .filter(node => node.matches('button, input, [tabindex]') && !node.disabled && visible(node)) : [];

// The spotlight exposes the real control. Only its normal click can advance.
export function Onboarding({ step, canContinue = true, onAction, onClose }) {
  const [geometry, setGeometry] = useState(null);
  const card = useRef(null), target = useRef(null), popupNode = useRef(null), callbacks = useRef({ onAction, onClose });
  callbacks.current = { onAction, onClose, canContinue };
  const [selector, instruction, mode, popupSelector] = tutorialSteps[step];
  useEffect(() => {
    let frame = 0, focused = false, stopped = false, described = null, previousDescription = null;
    const restoreDescription = () => {
      if (described) previousDescription === null ? described.removeAttribute('aria-describedby') : described.setAttribute('aria-describedby', previousDescription);
    };
    target.current = null; popupNode.current = null;
    setGeometry(null);
    const measure = () => {
      if (stopped) return;
      const element = [...document.querySelectorAll(selector)].find(visible);
      target.current = element || null;
      if (element) {
        if (element !== described) {
          restoreDescription();
          described = element; previousDescription = element.getAttribute('aria-describedby');
          element.setAttribute('aria-describedby', [previousDescription, 'onboarding-instruction'].filter(Boolean).join(' '));
          focused = false;
        }
        let rect = element.getBoundingClientRect();
        const viewport = window.visualViewport;
        const left = viewport?.offsetLeft || 0, top = viewport?.offsetTop || 0;
        const width = viewport?.width || innerWidth, height = viewport?.height || innerHeight;
        const cardWidth = Math.min(300, width - 24), cardHeight = card.current?.offsetHeight || 100;
        if (rect.top < top + 8 || rect.bottom > top + height - 8) {
          element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
          rect = element.getBoundingClientRect();
        }
        if (mode === 'input' && rect.bottom + cardHeight + 29 > top + height && rect.top - cardHeight - 29 < top) {
          element.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });
          rect = element.getBoundingClientRect();
        }
        // An open dropdown belongs to the target, so it stays lit and clickable.
        const popup = popupSelector && [...document.querySelectorAll(popupSelector)].find(visible);
        popupNode.current = popup || null;
        const area = popup ? popup.getBoundingClientRect() : rect;
        const hole = {
          x: Math.max(left, Math.min(rect.left, area.left) - 5), y: Math.max(top, Math.min(rect.top, area.top) - 5),
          right: Math.min(left + width, Math.max(rect.right, area.right) + 5),
          bottom: Math.min(top + height, Math.max(rect.bottom, area.bottom) + 5),
        };
        const below = hole.bottom + 12, above = hole.y - cardHeight - 12;
        const cardY = below + cardHeight <= top + height - 12 ? below
          : above >= top + 12 ? above : top + 12;
        const cardX = Math.max(left + 12, Math.min(hole.x, left + width - cardWidth - 12));
        const next = { ...hole, left, top, width, height, cardX, cardY, cardWidth };
        setGeometry(old => JSON.stringify(old) === JSON.stringify(next) ? old : next);
        if (!focused && rect.width && rect.height) {
          focusables(element)[0]?.focus({ preventScroll: true });
          focused = true;
        }
      } else setGeometry(null);
      // Follow sheet animations, scrolling and viewport changes without stale holes.
      frame = requestAnimationFrame(measure);
    };
    frame = requestAnimationFrame(measure);
    let advanced = false;
    const permitted = node => target.current?.contains(node) || popupNode.current?.contains(node) || card.current?.contains(node);
    const guard = event => {
      if (!permitted(event.target)) {
        event.preventDefault(); event.stopImmediatePropagation();
      }
    };
    const clicked = event => {
      const control = event.target.closest('button');
      if (!mode && !advanced && control && !control.disabled && target.current?.contains(control) && !event.defaultPrevented) {
        advanced = true;
        callbacks.current.onAction();
      }
    };
    const keydown = event => {
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopImmediatePropagation(); callbacks.current.onClose('skipped');
      } else if (mode === 'input' && event.key === 'Enter' && !event.isComposing && target.current?.contains(event.target)) {
        event.preventDefault(); event.stopImmediatePropagation();
        if (!advanced && callbacks.current.canContinue) { advanced = true; callbacks.current.onAction(); }
      } else if (event.key === 'Tab') {
        event.preventDefault(); event.stopImmediatePropagation();
        const controls = [...focusables(target.current), ...focusables(card.current)];
        const current = controls.indexOf(document.activeElement);
        controls[(current + (event.shiftKey ? -1 : 1) + controls.length) % controls.length]?.focus({ preventScroll: true });
      } else if (!permitted(event.target)) guard(event);
    };
    document.addEventListener('pointerdown', guard, true);
    document.addEventListener('click', guard, true);
    document.addEventListener('click', clicked);
    document.addEventListener('keydown', keydown, true);
    return () => {
      stopped = true; cancelAnimationFrame(frame);
      restoreDescription();
      document.removeEventListener('pointerdown', guard, true);
      document.removeEventListener('click', guard, true);
      document.removeEventListener('click', clicked);
      document.removeEventListener('keydown', keydown, true);
    };
  }, [selector, mode, popupSelector]);
  const g = geometry;
  const masks = g ? [
    { left: 0, top: 0, right: 0, height: g.y },
    { left: 0, top: g.y, width: g.x, height: g.bottom - g.y },
    { left: g.right, top: g.y, right: 0, height: g.bottom - g.y },
    { left: 0, top: g.bottom, right: 0, bottom: 0 },
  ] : [{ inset: 0 }];
  return createPortal(<div className="onboarding-coach" data-step={step}>
    {masks.map((style, i) => <div key={i} className="onboarding-mask" style={style} aria-hidden="true" />)}
    {g && <div className="onboarding-outline" aria-hidden="true" style={{ left: g.x, top: g.y, width: g.right - g.x, height: g.bottom - g.y }} />}
    <section className="onboarding-card" ref={card} role="region" aria-label="API 配置教程"
      style={g ? { left: g.cardX, top: g.cardY, width: g.cardWidth } : { left: 12, top: 12, width: 'min(300px, calc(100vw - 24px))' }}>
      <p id="onboarding-instruction" role="status" aria-live="polite" aria-atomic="true">{instruction}</p>
      <div><span>练习 · {step + 1}/{tutorialSteps.length}</span>
        <div className="onboarding-buttons">
          <button type="button" data-onboarding-close onClick={() => onClose('skipped')}>跳过教程</button>
          {mode && <button type="button" disabled={!canContinue} onClick={() => {
            focusables(target.current).find(node => node.matches('input'))?.blur(); onAction();
          }}>继续</button>}
        </div></div>
    </section>
  </div>, document.body);
}
