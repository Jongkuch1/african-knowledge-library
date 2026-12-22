import { useEffect, useRef, useState } from 'react';
import type { Config, User } from '../../../shared/types.ts';
import { api, useApi } from '../api.ts';

interface GoogleId {
  initialize(options: { client_id: string; callback: (response: { credential: string }) => void; ux_mode: 'popup' }): void;
  renderButton(parent: HTMLElement, options: { type: 'standard'; theme: 'outline'; size: 'large'; text: 'continue_with'; width: number }): void;
}
declare global {
  interface Window { google?: { accounts: { id: GoogleId } } }
}

let script: Promise<void> | undefined;

/** Google's script loads only when someone opens the log in page, never while they read. */
function loadScript(): Promise<void> {
  script ??= new Promise<void>((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = 'https://accounts.google.com/gsi/client';
    tag.async = true;
    tag.onload = () => resolve();
    tag.onerror = () => {
      tag.remove();
      script = undefined;
      reject(new Error("The Google button didn't load. Use your email instead, or load the page again."));
    };
    document.head.append(tag);
  });
  return script;
}

export default function GoogleButton({ onUser }: { onUser: (user: User) => void }) {
  const clientId = useApi<Config>('/config').data?.googleClientId;
  const box = useRef<HTMLDivElement>(null);
  const done = useRef(onUser);
  const [error, setError] = useState('');
  useEffect(() => { done.current = onUser; });

  useEffect(() => {
    if (!clientId) return;
    let live = true;
    loadScript().then(() => {
      const id = window.google?.accounts.id;
      if (!live || !id || !box.current) return;
      id.initialize({
        client_id: clientId,
        ux_mode: 'popup',
        callback: ({ credential }) => {
          setError('');
          api<User>('/google', { method: 'POST', body: { credential } }).then((user) => done.current(user), (e: Error) => setError(e.message));
        },
      });
      id.renderButton(box.current, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', width: Math.min(320, box.current.clientWidth) });
    }).catch((e: Error) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [clientId]);

  if (!clientId) return null;
  return (
    <div className="google">
      <div ref={box} className="google-button" />
      {error && <p role="alert" className="error">{error}</p>}
      <p className="small">Or use your email</p>
    </div>
  );
}
