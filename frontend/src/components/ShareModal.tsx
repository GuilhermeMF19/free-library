import { useEffect, useState } from 'react';
import { Check, Copy, Globe, Link2, Lock, RefreshCw, X } from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import type { LibraryVisibility } from '../types/api';

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
}

const VISIBILITY_OPTIONS: Array<{
  value: LibraryVisibility;
  label: string;
  description: string;
  icon: typeof Lock;
}> = [
  {
    value: 'private',
    label: 'Restrita',
    description: 'Apenas você pode acessar esta biblioteca.',
    icon: Lock,
  },
  {
    value: 'unlisted',
    label: 'Apenas com link',
    description: 'Qualquer pessoa com o link secreto pode ler (somente leitura).',
    icon: Link2,
  },
  {
    value: 'public',
    label: 'Pública',
    description: 'Acessível por um endereço público amigável em modo somente leitura.',
    icon: Globe,
  },
];

export function ShareModal({ open, onClose }: ShareModalProps) {
  const library = useLibraryStore((s) => s.library);
  const updateVisibility = useLibraryStore((s) => s.updateVisibility);

  const [visibility, setVisibility] = useState<LibraryVisibility>('private');
  const [slug, setSlug] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !library) return;
    setVisibility(library.visibility ?? 'private');
    setSlug(library.public_slug ?? '');
    setError(null);
    setCopied(false);
  }, [open, library]);

  if (!open || !library) {
    return null;
  }

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
  const shareUrl =
    library.visibility === 'public' && library.public_slug
      ? `${origin}/b/${library.public_slug}`
      : library.visibility === 'unlisted' && library.share_token
        ? `${origin}/s/${library.share_token}`
        : null;

  const handleSave = async (regenerateToken = false) => {
    setSaving(true);
    setError(null);
    setCopied(false);
    try {
      const updated = await updateVisibility({
        visibility,
        public_slug:
          visibility === 'public' && slug.trim() ? slug.trim() : undefined,
        regenerate_share_token: regenerateToken,
      });
      if (updated?.public_slug) {
        setSlug(updated.public_slug);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível atualizar o compartilhamento.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!shareUrl || typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-zinc-100 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar compartilhamento"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
        >
          <X className="h-4 w-4" />
        </button>

        <h2 id="share-modal-title" className="text-base font-semibold text-zinc-100">
          Compartilhar Biblioteca
        </h2>
        <p className="mt-1 text-xs text-zinc-400">
          Visitantes veem apenas livros não privados em modo 100% somente leitura.
        </p>

        <div className="mt-4 space-y-2">
          {VISIBILITY_OPTIONS.map((option) => {
            const Icon = option.icon;
            const active = visibility === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setVisibility(option.value)}
                className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${
                  active
                    ? 'border-amber-500/60 bg-amber-500/10'
                    : 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700'
                }`}
              >
                <Icon
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    active ? 'text-amber-400' : 'text-zinc-400'
                  }`}
                />
                <div>
                  <div className="text-xs font-semibold text-zinc-100">
                    {option.label}
                  </div>
                  <div className="mt-0.5 text-[11px] text-zinc-400">
                    {option.description}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {visibility === 'public' && (
          <div className="mt-4">
            <label
              htmlFor="share-public-slug"
              className="mb-1 block text-xs font-medium text-zinc-400"
            >
              Endereço público (/b/slug)
            </label>
            <input
              id="share-public-slug"
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="ex: minha-estante"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
            />
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-lg border border-red-500/30 bg-red-950/70 px-3 py-2 text-xs text-red-200">
            {error}
          </div>
        )}

        {shareUrl && (
          <div className="mt-4 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
            <label className="mb-1.5 block text-[11px] font-medium text-zinc-400">
              Link de leitura compartilhado
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                aria-label="Link de compartilhamento"
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handleCopy()}
                aria-label="Copiar link"
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copiar
                  </>
                )}
              </button>
            </div>
            {library.visibility === 'unlisted' && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave(true)}
                className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-400 hover:text-amber-300 disabled:opacity-50"
              >
                <RefreshCw className="h-3 w-3" />
                Gerar novo link (revoga o anterior)
              </button>
            )}
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-900"
          >
            Fechar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave(false)}
            className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-60"
          >
            {saving ? 'Salvando...' : 'Salvar compartilhamento'}
          </button>
        </div>
      </div>
    </div>
  );
}
