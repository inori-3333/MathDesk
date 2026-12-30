import React from 'react';
import { Button, Toast } from '@douyinfe/semi-ui';

export function notifyFileSaved(raw) {
  let saved;
  try { saved = JSON.parse(raw); } catch { return; }
  if (typeof saved?.id !== 'string' || !saved.id) return;
  let opened = false;
  Toast.info({
    id: 'mathdesk-notify',
    duration: 4.5,
    content: <span className="file-saved-toast">
      <span>文件已保存</span>
      <Button theme="borderless" type="primary" size="small" onClick={() => {
        if (opened) return;
        opened = true;
        Toast.close('mathdesk-notify');
        try { window.Native.openSavedFile(saved.id); }
        catch { Toast.error('打开失败，请从保存位置打开文件'); }
      }}>打开</Button>
    </span>,
  });
}
