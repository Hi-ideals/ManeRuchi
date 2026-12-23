import { ImageUp } from 'lucide-react';
import { useRef } from 'react';
import { showToast } from './toast.jsx';
import { Button } from './ui.jsx';

const MAX_MB = 5;
export const PHOTO_RULES = `JPG, PNG or WebP, up to ${MAX_MB} MB.`;

/** Opens the phone's gallery or the computer's files, and reports the chosen photo. */
export function PhotoButton({ onPick, children, ...props }) {
  const input = useRef(null);
  const pick = (event) => {
    const [file] = event.target.files;
    event.target.value = ''; // So that choosing the same file again is noticed.
    if (!file) return;
    if (file.size > MAX_MB * 1024 * 1024) showToast(`This photo is over ${MAX_MB} MB. Choose a smaller one.`);
    else onPick(file);
  };
  return (
    <>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pick} />
      <Button onClick={() => input.current.click()} {...props}>
        <ImageUp className="size-5" aria-hidden="true" /> {children}
      </Button>
    </>
  );
}
