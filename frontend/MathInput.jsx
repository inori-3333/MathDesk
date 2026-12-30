import React, {useRef, useState, useLayoutEffect} from 'react';
import {Button, TextArea} from '@douyinfe/semi-ui';
import {MathPreview, MathText} from './MathText';
import {insertLatex, latexGroups} from './latexInput';

export function MathInput({id, label, value, onChange, disabled}) {
  const input = useRef(null);
  const selection = useRef({start: value.length, end: value.length});
  const pending = useRef(null);
  const [error, setError] = useState('');
  // Also run when the inserted text equals the previous value.
  const [revision, setRevision] = useState(0);
  useLayoutEffect(() => {
    if (!pending.current || !input.current) return;
    const {selectionStart, selectionEnd} = pending.current;
    input.current.focus({preventScroll: true});
    input.current.setSelectionRange(selectionStart, selectionEnd);
    selection.current = {start: selectionStart, end: selectionEnd};
    pending.current = null;
  }, [value, revision]);
  const remember = () => {
    if (input.current) selection.current = {start: input.current.selectionStart, end: input.current.selectionEnd};
  };
  const insert = item => {
    if (disabled) return;
    const result = insertLatex(value, selection.current.start, selection.current.end, item);
    setError(result.error || '');
    if (result.error) return;
    pending.current = result;
    onChange(result.value);
    setRevision(n => n + 1);
  };
  const buttons = items => items.map(item => <Button key={item[0]} size="small" disabled={disabled}
    className={item[3] ? 'latex-mode-button' : undefined}
    aria-label={`插入${item[1]}`} title={item[2].replace(/[«»]/g, '')}
    onMouseDown={e => e.preventDefault()} onClick={() => insert(item)}>
    {item[3] ? <span>{item[1]}</span> :
      <MathText inlineMath text={`$${symbolPreview[item[0]] || item[2].replace(/[«»]/g, '')}$`} />}
  </Button>);
  return <div className="field math-input">
    <span><label htmlFor={id}>{label}</label></span>
    <TextArea ref={input} id={id} value={value} disabled={disabled}
      autosize={{minRows: 3, maxRows: 10}}
      onSelect={remember} onBlur={remember} onKeyUp={remember} onClick={remember}
      onChange={v => { setError(''); onChange(v); }}/>
    {error && <p className="latex-input-error" role="alert">{error}</p>}
    <MathPreview text={value}/>
    <div className="latex-tools" role="group" aria-label={`${label}公式快捷输入`}>
      <div className="latex-buttons">{buttons(latexGroups[0].items)}</div>
      <div className="latex-symbol-columns">
        {latexGroups.slice(1).map(group => <div key={group.name} className="latex-symbol-column"
          role="group" aria-label={group.name}>{buttons(group.items)}</div>)}
      </div>
    </div>
  </div>;
}

// Compact previews keep symbols readable in the responsive button grid.
const symbolPreview = {
  cases: String.raw`\begin{cases}x\\y\end{cases}`,
  set: String.raw`\{x\}`,
  angle: String.raw`\angle`,
  triangle: String.raw`\triangle`,
  sum: String.raw`\sum`,
  limit: String.raw`\lim`,
  integral: String.raw`\int`,
};
