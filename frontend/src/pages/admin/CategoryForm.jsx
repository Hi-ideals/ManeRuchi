import { useRef, useState } from 'react';
import { deleteCategory, saveCategory, setCategoryImage, useHomeChange, useRefreshHome } from '../../api/admin-home.js';
import { CategoryPicture } from '../../components/Categories.jsx';
import { PHOTO_RULES, PhotoButton } from '../../components/PhotoButton.jsx';
import { showToast } from '../../components/toast.jsx';
import { Button, ConfirmButton, Field, FormError } from '../../components/ui.jsx';
import { useForm } from '../../hooks/useForm.js';
import { usePreview } from '../../hooks/usePreview.js';

export function CategoryForm({ category, onDone }) {
  // `undefined` keeps the photo, `null` removes it, and a file replaces it.
  const [photo, setPhoto] = useState(undefined);
  const preview = usePreview(photo);
  const refresh = useRefreshHome();
  // If only the photo fails, saving again must not create the category twice.
  const savedId = useRef(category?.id);
  const form = useForm(
    { name: category?.name ?? '', emoji: category?.emoji ?? '', isActive: category?.isActive ?? true },
    async (values) => {
      try {
        savedId.current = (await saveCategory(savedId.current, values)).id;
        if (photo || (photo === null && category?.image)) await setCategoryImage(savedId.current, photo);
      } finally {
        refresh();
      }
      showToast(`${values.name.trim()} saved ✨`);
      onDone();
    },
  );
  const remove = useHomeChange(deleteCategory, 'Category deleted');

  const saved = photo === undefined ? category?.image : null;
  const image = preview ? { thumbUrl: preview } : saved;
  return (
    <form {...form.formProps} className="flex flex-col gap-4">
      <FormError>{form.message}</FormError>
      <div className="flex items-center gap-5">
        <CategoryPicture category={{ emoji: form.values.emoji || '🍽️', image }} className="w-28 shrink-0" />
        <div>
          <PhotoButton variant="outline" onPick={setPhoto}>{image ? 'Change photo' : 'Add photo'}</PhotoButton>
          {image && <Button variant="quiet" onClick={() => setPhoto(null)}>Remove photo</Button>}
          <p className="mt-2 text-sm leading-snug text-muted">
            Use a square photo, at least 500 × 500 pixels, with the food in the middle: it is shown in a circle, so the corners are cut off. {PHOTO_RULES}
          </p>
        </div>
      </div>
      <div className="flex gap-3">
        <Field label="Name" maxLength={30} placeholder="Veg Meal" className="flex-1" {...form.field('name')} />
        <Field label="Emoji (optional)" placeholder="🍛" className="w-28" {...form.field('emoji')} />
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
        <input type="checkbox" className="size-6 accent-wood-800" checked={form.values.isActive}
          onChange={(event) => form.set('isActive', event.target.checked)} />
        Show on the home page
      </label>
      <Button type="submit" busy={form.busy}>Save</Button>
      {category && (
        <ConfirmButton busy={remove.isPending} confirm={`Tap again to delete ${category.name}`}
          onConfirm={() => remove.mutate(category.id, { onSuccess: onDone })}>Delete category</ConfirmButton>
      )}
    </form>
  );
}
