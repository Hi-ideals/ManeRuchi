import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ChevronRight, EyeOff, Plus } from 'lucide-react';
import { useState } from 'react';
import { orderCategories, setHeroImage, useHomeChange } from '../../api/admin-home.js';
import { adminHomeQuery } from '../../api/queries.js';
import { CategoryPicture } from '../../components/Categories.jsx';
import { LeafMeal } from '../../components/LeafMeal.jsx';
import { BannerPhoto } from '../../components/MealPicture.jsx';
import { PHOTO_RULES, PhotoButton } from '../../components/PhotoButton.jsx';
import { Sheet } from '../../components/Sheet.jsx';
import { Button, LoadError, Skeleton } from '../../components/ui.jsx';
import { useSheet } from '../../hooks/useSheet.js';
import { useTitle } from '../../hooks/useTitle.js';
import { TabPage } from '../../layouts/Page.jsx';
import { CategoryForm } from './CategoryForm.jsx';

export function HomeEditorPage() {
  useTitle('Home page photos');
  const { data, isPending, error, refetch } = useQuery(adminHomeQuery());
  return (
    <TabPage title="Home page photos" width="max-w-4xl">
      <p className="text-lg leading-snug text-muted">Changes appear on the website and in the app straight away.</p>
      {isPending && <Skeleton className="mt-6 h-96" />}
      {error && !data && <LoadError error={error} retry={refetch} />}
      {data && (
        <div className="mt-6 flex flex-col gap-8">
          <Banner image={data.heroImage} />
          <CategoryList categories={data.categories} />
        </div>
      )}
    </TabPage>
  );
}

function Banner({ image }) {
  const change = useHomeChange(setHeroImage, 'Banner updated ✨');
  return (
    <section className="grid overflow-hidden rounded-3xl bg-white shadow-card md:grid-cols-2">
      <div className="grid h-60 place-items-center bg-wood-800 p-4">
        {image ? <BannerPhoto src={image.thumbUrl} className="max-h-52 w-auto max-w-full" /> : <LeafMeal className="h-52" />}
      </div>
      <div className="flex flex-col justify-center gap-3 p-5 md:p-7">
        <h2 className="text-2xl">Banner picture</h2>
        <p className="leading-snug text-muted">
          {image ? 'Your photo is shown.' : 'The drawing is shown until you upload a photo.'} It is cut to a circle,
          so a plate seen from above looks best. {PHOTO_RULES}
        </p>
        <div className="flex flex-wrap gap-2">
          <PhotoButton busy={change.isPending} onPick={(file) => change.mutate(file)}>
            {image ? 'Change photo' : 'Upload photo'}
          </PhotoButton>
          {image && <Button variant="quiet" disabled={change.isPending} onClick={() => change.mutate(null)}>Use the drawing</Button>}
        </div>
      </div>
    </section>
  );
}

function CategoryList({ categories }) {
  const sheet = useSheet('category');
  const [editing, setEditing] = useState(null);
  const reorder = useHomeChange(orderCategories);
  const open = (category) => { setEditing(category); sheet.open(); };
  const move = (index, step) => {
    const ids = categories.map((category) => category.id);
    [ids[index], ids[index + step]] = [ids[index + step], ids[index]];
    reorder.mutate(ids);
  };
  const arrow = 'tap grid size-11 place-items-center rounded-full text-muted hover:bg-wood-50 disabled:opacity-25';
  return (
    <section>
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-2xl">Food categories</h2>
        <Button variant="dark" onClick={() => open(null)}><Plus className="size-5" aria-hidden="true" /> Add</Button>
      </div>
      <p className="mt-1 text-muted">Tap a category to add its photo. Without a photo, its emoji is shown.</p>
      <ul className="mt-4 divide-y divide-line overflow-hidden rounded-3xl bg-white shadow-card">
        {categories.map((category, index) => (
          <li key={category.id} className="flex items-center pr-2">
            <button type="button" onClick={() => open(category)} className="tap flex min-w-0 flex-1 items-center gap-4 p-3 text-left">
              <CategoryPicture category={category} className={`w-16 shrink-0 ${category.isActive ? '' : 'opacity-40'}`} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-display text-xl font-bold leading-tight">{category.name}</span>
                <span className="flex items-center gap-1 text-sm text-muted">
                  {!category.isActive && <><EyeOff className="size-4" aria-hidden="true" /> Hidden · </>}
                  {category.image ? 'Photo' : 'Emoji'}
                </span>
              </span>
              <ChevronRight className="size-5 text-muted" aria-hidden="true" />
            </button>
            <button type="button" className={arrow} aria-label={`Move ${category.name} up`}
              disabled={index === 0 || reorder.isPending} onClick={() => move(index, -1)}><ArrowUp className="size-5" aria-hidden="true" /></button>
            <button type="button" className={arrow} aria-label={`Move ${category.name} down`}
              disabled={index === categories.length - 1 || reorder.isPending} onClick={() => move(index, 1)}><ArrowDown className="size-5" aria-hidden="true" /></button>
          </li>
        ))}
      </ul>
      <Sheet isOpen={sheet.isOpen} onClose={sheet.close} title={editing ? 'Edit category' : 'New category'}>
        <CategoryForm key={`${sheet.isOpen}-${editing?.id}`} category={editing} onDone={sheet.close} />
      </Sheet>
    </section>
  );
}
