import { Copy, Download } from 'lucide-react';
import { useStore } from '../lib/store';
import { copyText, downloadFile } from '../lib/format';
import { Modal } from './ui';

/** Shows exported text with Copy and Download. Copy works even where downloads are blocked (e.g. sandboxed previews). */
export function ExportDialog({ name, content, mime, onClose }: { name: string; content: string; mime: string; onClose: () => void }) {
  const { toast } = useStore();
  return (
    <Modal open onClose={onClose} wide="lg" title={`Export: ${name}`}
      footer={<>
        <button className="btn btn-secondary" onClick={() => downloadFile(name, content, mime)}><Download className="h-4 w-4" /> Download file</button>
        <button className="btn btn-primary" onClick={async () => toast((await copyText(content)) ? 'Copied to clipboard' : 'Copy failed: select the text and copy it', 'success')}><Copy className="h-4 w-4" /> Copy</button>
      </>}>
      <p className="mb-2 text-xs text-slate-500">If the download is blocked in this preview, copy the text and paste it into a file named <b>{name}</b>.</p>
      <textarea readOnly className="input h-72 font-mono text-[11px]" value={content} onFocus={(e) => e.currentTarget.select()} />
    </Modal>
  );
}
