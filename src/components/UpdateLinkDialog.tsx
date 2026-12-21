import { useEffect, useState } from 'react';
import { useStore } from '../lib/store';
import { isPlaceholderUrl, isValidHttpUrl, relTime } from '../lib/format';
import { guessPlatform } from '../lib/localParse';
import { Modal, Notice } from './ui';

/** Lets the user replace an expired / moved post URL. Validates http(s) and stamps lastChecked. */
export function UpdateLinkDialog({ listingId, onClose }: { listingId: string | null; onClose: () => void }) {
  const { state, updateListing, toast } = useStore();
  const l = state.listings.find((x) => x.id === listingId);
  const [url, setUrl] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    setUrl(l?.postUrl ?? '');
    setErr('');
  }, [listingId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!l) return null;

  const save = () => {
    const v = url.trim();
    if (!isValidHttpUrl(v)) return setErr('Enter a full link starting with http:// or https://');
    if (isPlaceholderUrl(v)) return setErr('That looks like a placeholder address, not a real post.');
    const patch: Parameters<typeof updateListing>[1] = { postUrl: v, lastChecked: new Date().toISOString() };
    if (l.platform === 'Other') patch.platform = guessPlatform('', v);
    updateListing(l.id, patch);
    toast('Post link updated', 'success');
    onClose();
  };

  return (
    <Modal
      open={!!listingId}
      onClose={onClose}
      title="Update post link"
      footer={
        <>
          {l.postUrl && (
            <button className="btn btn-ghost mr-auto text-rose-600" onClick={() => { updateListing(l.id, { postUrl: null, lastChecked: new Date().toISOString() }); toast('Link removed'); onClose(); }}>
              Remove link
            </button>
          )}
          <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={save}>Save link</button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="text-sm text-slate-600">{l.title}</div>
        <label className="label">Direct URL of the individual post (Jiji ad page, Telegram post t.me/channel/123, Facebook post…)</label>
        <input className="input" autoFocus value={url} onChange={(e) => { setUrl(e.target.value); setErr(''); }} onKeyDown={(e) => e.key === 'Enter' && save()} placeholder="https://jiji.com.et/bole/laptops/…html" />
        {err && <div className="text-sm text-rose-600">{err}</div>}
        <div className="text-xs text-slate-500">Last checked: {relTime(l.lastChecked)}</div>
        {l.sourceType === 'DEMO' && (
          <Notice>This is a DEMO record. Adding a link doesn't make it real; the DEMO badge stays until you change the source type.</Notice>
        )}
      </div>
    </Modal>
  );
}
