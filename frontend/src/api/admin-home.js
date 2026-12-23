import { useMutation, useQueryClient } from '@tanstack/react-query';
import { showToast } from '../components/toast.jsx';
import { api } from './client.js';

const photo = (file) => {
  const body = new FormData();
  body.append('image', file);
  return body;
};

/** Without a file, the photo is removed. */
const setImage = (path, file) =>
  api(path, file ? { method: 'PUT', body: photo(file) } : { method: 'DELETE' });

export const setHeroImage = (file) => setImage('/admin/home/hero-image', file);
export const setCategoryImage = (id, file) => setImage(`/admin/home/categories/${id}/image`, file);
export const orderCategories = (ids) => api('/admin/home/categories/order', { method: 'PUT', body: { ids } });
export const deleteCategory = (id) => api(`/admin/home/categories/${id}`, { method: 'DELETE' });
export async function saveCategory(id, body) {
  const { category } = await api(`/admin/home/categories${id ? `/${id}` : ''}`, { method: id ? 'PATCH' : 'POST', body });
  return category;
}

/** Refreshes both the admin's list and the public home page. */
export function useRefreshHome() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['home'] });
}

/** For a change made with one tap: refreshes the page and shows how it went. */
export function useHomeChange(change, message) {
  const refresh = useRefreshHome();
  return useMutation({
    mutationFn: change,
    onSuccess: () => { if (message) showToast(message); },
    onError: (error) => showToast(error.message),
    onSettled: refresh,
  });
}
