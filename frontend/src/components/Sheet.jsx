import { X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';

/** Use with `useSheet`, which also closes it on the Android Back button. */
export function Sheet({ isOpen, onClose, title, children }) {
  const ref = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (isOpen && !dialog.open) {
      dialog.showModal();
      // Not the Close button, which would show a focus ring on every open.
      dialog.focus();
    }
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      className="sheet outline-none"
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === ref.current) onClose(); }}
    >
      <div className="safe-bottom px-5 pt-3 md:p-7">
        <div className="mx-auto h-1.5 w-10 rounded-full bg-line md:hidden" />
        <div className="mt-3 flex items-center justify-between md:mt-0">
          <h2 id={titleId} className="text-2xl">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close"
            className="tap -mr-2 grid size-11 place-items-center rounded-full text-muted hover:bg-wood-50">
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="pb-5 pt-3 md:pb-0">{children}</div>
      </div>
    </dialog>
  );
}
