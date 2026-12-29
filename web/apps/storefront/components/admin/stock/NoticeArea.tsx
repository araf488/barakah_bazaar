'use client';

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

const Announce = createContext<(text: string) => void>(() => undefined);

/** Says something above the list a control sits in, for a control that may vanish with its row. */
export const useAnnounce = () => useContext(Announce);

/**
 * A list with room for a message over it. The message takes the focus, which the row that was
 * acted on may just have lost, and so is read out.
 */
export function NoticeArea({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<{ text: string; at: number } | null>(null);
  const messageRef = useRef<HTMLParagraphElement>(null);
  const announce = useCallback((text: string) => setNotice({ text, at: Date.now() }), []);

  useEffect(() => {
    messageRef.current?.focus();
  }, [notice]);

  return (
    <Announce.Provider value={announce}>
      {notice ? (
        <p
          ref={messageRef}
          tabIndex={-1}
          role="status"
          className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium break-words text-green-800"
        >
          {notice.text}
        </p>
      ) : null}
      {children}
    </Announce.Provider>
  );
}
