import { infiniteQueryOptions } from '@tanstack/react-query';
import { api, withQuery } from './client.js';

/** A list that loads page by page, for any endpoint that takes `page` and `pageSize`. */
export const pagedQuery = (queryKey, path, params = {}, pageSize = 20) =>
  infiniteQueryOptions({
    queryKey: [...queryKey, params],
    queryFn: ({ pageParam }) => api(withQuery(path, { ...params, page: pageParam, pageSize })),
    initialPageParam: 1,
    getNextPageParam: ({ page, pageSize: size, total }) => (page * size < total ? page + 1 : undefined),
  });

export const allOf = (query, name) => query.data?.pages.flatMap((page) => page[name]) ?? [];
