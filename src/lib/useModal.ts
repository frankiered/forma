'use client';

import { useLayoutEffect, type RefObject } from 'react';

/** Opens a dialog over the page, and closes it while it is still there, so the browser gives focus back to what opened it. */
export function useModal(box: RefObject<HTMLDialogElement | null>) {
  useLayoutEffect(() => {
    const dialog = box.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, [box]);
}
