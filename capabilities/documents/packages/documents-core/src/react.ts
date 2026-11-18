"use client";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import type { DocumentFilter, DocumentList } from "./contracts.js";
import {
  documentsListOptions,
  uploadDocument,
  type DocumentKeys,
  type DocumentsTransport,
  type UploadFile,
} from "./client.js";

/**
 * Headless TanStack Query bindings. Server state lives only in the query
 * cache; no component owns a loading flag or a copy of the list.
 *
 * The mutation behavior is exported as plain option builders so it can be
 * tested — and reused — without React.
 */

export function uploadDocumentMutationOptions(client: QueryClient, transport: DocumentsTransport, keys: DocumentKeys) {
  return {
    mutationFn: (file: UploadFile) => uploadDocument(transport, file),
    onSettled: () => client.invalidateQueries({ queryKey: keys.lists() }),
  };
}

/** Optimistic removal from every cached list, rolled back on failure, reconciled when settled. */
export function removeDocumentMutationOptions(client: QueryClient, transport: DocumentsTransport, keys: DocumentKeys) {
  return {
    mutationFn: (id: string) => transport.remove(id),
    onMutate: async (id: string) => {
      await client.cancelQueries({ queryKey: keys.lists() });
      const snapshot = client.getQueriesData<DocumentList>({ queryKey: keys.lists() });
      client.setQueriesData<DocumentList>({ queryKey: keys.lists() }, (list) =>
        list && list.items.some((item) => item.id === id)
          ? { ...list, items: list.items.filter((item) => item.id !== id), total: Math.max(0, list.total - 1) }
          : list
      );
      return { snapshot };
    },
    onError: (_error: unknown, _id: string, context: { snapshot: [readonly unknown[], DocumentList | undefined][] } | undefined) => {
      for (const [key, value] of context?.snapshot ?? []) client.setQueryData(key, value);
    },
    onSettled: () => client.invalidateQueries({ queryKey: keys.lists() }),
  };
}

export function useDocuments(transport: DocumentsTransport, keys: DocumentKeys, filter: DocumentFilter = {}) {
  return useQuery({
    ...documentsListOptions(transport, keys, filter),
    // Changing page or filter never blanks the list.
    placeholderData: keepPreviousData,
  });
}

export function useUploadDocument(transport: DocumentsTransport, keys: DocumentKeys) {
  return useMutation(uploadDocumentMutationOptions(useQueryClient(), transport, keys));
}

export function useRemoveDocument(transport: DocumentsTransport, keys: DocumentKeys) {
  return useMutation(removeDocumentMutationOptions(useQueryClient(), transport, keys));
}

/** Signed links are short-lived, so a download is fetched on demand, never cached. */
export function useDocumentDownload(transport: DocumentsTransport) {
  return useMutation({ mutationFn: (id: string) => transport.download(id) });
}
