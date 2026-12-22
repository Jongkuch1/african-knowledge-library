import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { BookCard, EntryCard, User } from '../../shared/types.ts';
import { api } from './api.ts';

export type SavedType = 'entry' | 'book';
export interface SavedItems { entries: EntryCard[]; books: BookCard[] }

interface UserState {
  user: User | null;
  /** False until we know whether the visitor is logged in. */
  ready: boolean;
  setUser: (user: User | null) => void;
  isSaved: (type: SavedType, slug: string) => boolean;
  toggleSaved: (type: SavedType, slug: string) => Promise<void>;
}

const UserContext = createContext<UserState | null>(null);

export function UserProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    api<User | null>('/me').then(setUser, () => undefined).finally(() => setReady(true));
  }, []);

  const userId = user?.id;
  useEffect(() => {
    if (userId === undefined) return setSaved(new Set());
    api<SavedItems>('/saved').then(
      ({ entries, books }) => setSaved(new Set([...entries.map((e) => `entry/${e.slug}`), ...books.map((b) => `book/${b.slug}`)])),
      () => undefined,
    );
  }, [userId]);

  const toggleSaved = useCallback(async (type: SavedType, slug: string) => {
    const key = `${type}/${slug}`;
    const remove = saved.has(key);
    await api(`/saved/${key}`, { method: remove ? 'DELETE' : 'PUT' });
    setSaved((old) => {
      const next = new Set(old);
      if (remove) next.delete(key);
      else next.add(key);
      return next;
    });
  }, [saved]);

  const value = useMemo<UserState>(
    () => ({ user, ready, setUser, isSaved: (type, slug) => saved.has(`${type}/${slug}`), toggleSaved }),
    [user, ready, saved, toggleSaved],
  );
  return <UserContext value={value}>{children}</UserContext>;
}

export function useUser(): UserState {
  const state = use(UserContext);
  if (!state) throw new Error('useUser needs a UserProvider');
  return state;
}
