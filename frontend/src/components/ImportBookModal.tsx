import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { FileUp, Upload, X } from 'lucide-react';
import { apiClient, isPlanLimitError } from '../api/client';
import { useLibraryStore } from '../store/useLibraryStore';

const MAX_IMPORT_BYTES = 10_485_760; // 10 MB
const ALLOWED_EXTENSIONS = ['.md', '.txt', '.pdf'];

interface ImportBookModalProps {
  open: boolean;
  onClose: () => void;
}

function hasAllowedExtension(filename: string): boolean {
  const lower = filename.toLowerCase();
  return ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function ImportBookModal({ open, onClose }: ImportBookModalProps) {
  const library = useLibraryStore((s) => s.library);
  const setLibrary = useLibraryStore((s) => s.setLibrary);
  const setActiveBook = useLibraryStore((s) => s.setActiveBook);

  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [shelfId, setShelfId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setTitle('');
    setShelfId(library?.shelves[0]?.id ?? '');
    setError(null);
  }, [open, library?.shelves]);

  if (!open) {
    return null;
  }

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0] ?? null;
    setError(null);

    if (!selected) {
      setFile(null);
      return;
    }

    if (!hasAllowedExtension(selected.name)) {
      setFile(null);
      setError('Formato não suportado. Envie um arquivo .md, .txt ou .pdf.');
      return;
    }

    if (selected.size > MAX_IMPORT_BYTES) {
      setFile(null);
      setError('O arquivo excede o limite de 10 MB.');
      return;
    }

    setFile(selected);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Selecione um arquivo .md, .txt ou .pdf para importar.');
      return;
    }

    if (file.size > MAX_IMPORT_BYTES) {
      setError('O arquivo excede o limite de 10 MB.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('file', file);
      if (title.trim()) {
        formData.append('title', title.trim());
      }
      if (shelfId) {
        formData.append('shelf_id', shelfId);
      }

      const imported = await apiClient.importBook(formData);
      const refreshed = await apiClient.getMyLibrary();
      setLibrary(refreshed);
      setActiveBook(imported);
      onClose();
    } catch (err) {
      if (isPlanLimitError(err)) {
        useLibraryStore.setState({ planLimitModal: err.payload });
        onClose();
      } else {
        setError(
          err instanceof Error ? err.message : 'Não foi possível importar o documento.',
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-book-title"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar importação"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
            <FileUp className="h-4 w-4" />
          </div>
          <div>
            <h2 id="import-book-title" className="text-base font-semibold text-zinc-100">
              Importar Documento
            </h2>
            <p className="text-xs text-zinc-400">
              Arquivos .md, .txt ou .pdf (máximo 10 MB)
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <div>
            <label
              htmlFor="import-book-file"
              className="mb-1 block text-xs font-medium text-zinc-400"
            >
              Arquivo (.md, .txt, .pdf)
            </label>
            <input
              id="import-book-file"
              type="file"
              accept=".md,.txt,.pdf,text/markdown,text/plain,application/pdf"
              onChange={handleFileChange}
              className="block w-full cursor-pointer rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-300 file:mr-3 file:rounded-lg file:border-0 file:bg-amber-500/20 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-amber-300 hover:file:bg-amber-500/30"
            />
            {file && (
              <p className="mt-1 text-[11px] text-emerald-400">
                Selecionado: {file.name} ({(file.size / 1024).toFixed(1)} KB)
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="import-book-custom-title"
              className="mb-1 block text-xs font-medium text-zinc-400"
            >
              Título (opcional)
            </label>
            <input
              id="import-book-custom-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Deixe vazio para extrair automaticamente"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
            />
          </div>

          {library && library.shelves.length > 0 && (
            <div>
              <label
                htmlFor="import-book-shelf"
                className="mb-1 block text-xs font-medium text-zinc-400"
              >
                Prateleira de destino
              </label>
              <select
                id="import-book-shelf"
                value={shelfId}
                onChange={(e) => setShelfId(e.target.value)}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
              >
                {library.shelves.map((shelf) => (
                  <option key={shelf.id} value={shelf.id}>
                    {shelf.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-950/50 px-3 py-2 text-xs text-red-300"
            >
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-zinc-800 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-900"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {submitting ? 'Importando...' : 'Importar Livro'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
