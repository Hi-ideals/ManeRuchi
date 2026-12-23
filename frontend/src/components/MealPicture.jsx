import { useQuery } from '@tanstack/react-query';
import { homeQuery } from '../api/queries.js';
import { LeafMeal } from './LeafMeal.jsx';

/**
 * The admin's banner photo in its own shape, nothing cut off. The shadow follows the picture's
 * outline, so a cut-out photo with a see-through background floats without a box around it.
 */
export const BannerPhoto = ({ src, className = '', ...props }) => (
  <img src={src} alt="" className={`h-auto rounded-3xl object-contain drop-shadow-[0_18px_28px_rgba(0,0,0,0.35)] ${className}`} {...props} />
);

/**
 * The banner photo chosen by the admin, or the drawing when there is none.
 * A `null` class leaves that one out, so the two can sit in different places.
 */
export function MealPicture({ photoClass, drawingClass }) {
  const { data, isPending } = useQuery(homeQuery());
  // Nothing for a moment is better than a drawing that jumps to a photo.
  if (isPending) return null;
  if (data?.heroImage) return photoClass === null ? null : <BannerPhoto src={data.heroImage.url} className={photoClass} />;
  return drawingClass === null ? null : <LeafMeal className={drawingClass} />;
}
