import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Camera,
  CheckCircle2,
  Flame,
  Lock,
  Trash2,
  Trophy,
  User as UserIcon,
} from 'lucide-react';
import { ApiError, apiClient } from '../api/client';
import { EloBadge, getEloRingClass } from '../components/EloBadge';
import { useLibraryStore } from '../store/useLibraryStore';
import type { ProfileResponse } from '../types/api';

const MAX_AVATAR_BYTES = 2_097_152;
const ALLOWED_AVATAR_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function ProfilePage() {
  const navigate = useNavigate();
  const mode = useLibraryStore((s) => s.mode);
  const storeLoading = useLibraryStore((s) => s.loading);
  const user = useLibraryStore((s) => s.user);
  const setUser = useLibraryStore((s) => s.setUser);
  const setAuthModalOpen = useLibraryStore((s) => s.setAuthModalOpen);
  const syncGamification = useLibraryStore((s) => s.syncGamification);

  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== 'authenticated') {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    void apiClient
      .getProfile()
      .then((data) => {
        if (cancelled) return;
        setProfile(data);
        setName(data.name);
        setBio(data.bio ?? '');
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Erro ao carregar perfil.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode]);

  const syncStoreUser = (updated: ProfileResponse) => {
    if (!user) return;
    setUser({
      ...user,
      name: updated.name,
      avatar_url: updated.avatar_url,
      level: updated.stats.level,
      elo: updated.stats.elo,
    });
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('O nome não pode ficar em branco.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await apiClient.updateProfile({
        name: trimmedName,
        bio: bio.trim() || null,
      });
      setProfile(updated);
      setName(updated.name);
      setBio(updated.bio ?? '');
      syncStoreUser(updated);
      void syncGamification(false);
      setNotice('Perfil atualizado com sucesso.');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.detail || err.message
          : 'Não foi possível salvar o perfil.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setNotice(null);

    if (!ALLOWED_AVATAR_TYPES.has(file.type)) {
      setError('Formato inválido. Envie uma imagem JPEG, PNG ou WebP.');
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setError('A imagem deve ter no máximo 2 MB.');
      return;
    }

    setUploading(true);
    try {
      const updated = await apiClient.uploadAvatar(file);
      setProfile(updated);
      syncStoreUser(updated);
      void syncGamification(false);
      setNotice('Foto de perfil atualizada.');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.detail || err.message
          : 'Falha ao enviar a foto de perfil.',
      );
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await apiClient.deleteAvatar();
      setProfile(updated);
      syncStoreUser(updated);
      setNotice('Foto de perfil removida.');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.detail || err.message
          : 'Não foi possível remover a foto.',
      );
    } finally {
      setUploading(false);
    }
  };

  if (mode !== 'authenticated' && storeLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950 text-zinc-400">
        <p className="text-sm">Carregando perfil...</p>
      </div>
    );
  }

  if (mode !== 'authenticated') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-950 px-4 text-zinc-100">
        <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 text-center">
          <UserIcon className="mx-auto h-10 w-10 text-amber-400" />
          <h1 className="mt-3 text-lg font-semibold">Perfil do Leitor</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Entre na sua conta para personalizar seu perfil, acompanhar seu Elo e desbloquear conquistas.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="rounded-xl border border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
            >
              Voltar para Biblioteca
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthModalOpen(true);
                navigate('/');
              }}
              className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
            >
              Entrar
            </button>
          </div>
        </div>
      </div>
    );
  }

  const stats = profile?.stats;
  const levelSpan = stats
    ? Math.max(1, stats.next_level_xp - stats.current_level_xp)
    : 100;
  const levelProgress = stats
    ? Math.min(100, Math.max(0, ((stats.xp - stats.current_level_xp) / levelSpan) * 100))
    : 0;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="border-b border-zinc-800 bg-zinc-950/90 px-4 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para Biblioteca
          </button>
          <span className="text-sm font-semibold text-zinc-300">
            Perfil & Gamificação
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        {loading && (
          <p className="text-sm text-zinc-400">Carregando perfil...</p>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-500/30 bg-red-950/70 px-4 py-3 text-sm text-red-200"
          >
            {error}
          </div>
        )}

        {notice && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/60 px-4 py-3 text-sm text-emerald-200">
            {notice}
          </div>
        )}

        {profile && stats && (
          <>
            <section className="grid gap-6 md:grid-cols-3">
              {/* Identity & Avatar Card */}
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-6">
                <div className="flex flex-col items-center text-center">
                  <div
                    className={`relative flex h-24 w-24 items-center justify-center overflow-hidden rounded-full bg-zinc-800 ring-4 ${getEloRingClass(stats.elo.key)}`}
                  >
                    {profile.avatar_url ? (
                      <img
                        src={profile.avatar_url}
                        alt={profile.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <UserIcon className="h-10 w-10 text-zinc-400" />
                    )}
                  </div>

                  <h1 className="mt-4 text-lg font-semibold">{profile.name}</h1>
                  <p className="text-xs text-zinc-400">{profile.email}</p>

                  <div className="mt-3">
                    <EloBadge elo={stats.elo} level={stats.level} size="md" />
                  </div>

                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700">
                      <Camera className="h-3.5 w-3.5" />
                      {uploading ? 'Enviando...' : 'Alterar foto'}
                      <input
                        data-testid="avatar-file-input"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        disabled={uploading}
                        onChange={handleAvatarChange}
                      />
                    </label>
                    {profile.avatar_url && (
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => void handleRemoveAvatar()}
                        className="inline-flex items-center gap-1 rounded-xl border border-red-500/30 bg-red-950/40 px-3 py-1.5 text-xs font-medium text-red-200 transition hover:bg-red-900/50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remover
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* XP, Streak & Edit Form */}
              <div className="space-y-6 md:col-span-2">
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-xs uppercase tracking-wider text-zinc-400">
                        Experiência total
                      </p>
                      <p className="text-2xl font-bold text-amber-400">
                        {stats.xp} XP
                      </p>
                    </div>
                    <div className="flex items-center gap-4 text-xs">
                      <div className="flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2">
                        <Flame className="h-4 w-4 text-orange-400" />
                        <div>
                          <p className="font-semibold text-zinc-100">
                            {stats.current_streak_days} dias
                          </p>
                          <p className="text-[11px] text-zinc-400">
                            Recorde: {stats.longest_streak_days} dias
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2">
                        <BookOpen className="h-4 w-4 text-sky-400" />
                        <div>
                          <p className="font-semibold text-zinc-100">
                            {stats.total_books_created} livros
                          </p>
                          <p className="text-[11px] text-zinc-400">
                            {stats.total_pomodoros_completed} pomodoros
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4">
                    <div className="mb-1.5 flex justify-between text-xs text-zinc-400">
                      <span>Nível {stats.level}</span>
                      <span>
                        {stats.xp} / {stats.next_level_xp} XP para Nível{' '}
                        {stats.level + 1}
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full rounded-full bg-amber-500 transition-all"
                        style={{ width: `${levelProgress}%` }}
                      />
                    </div>
                  </div>
                </div>

                <form
                  onSubmit={handleSave}
                  className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-6"
                >
                  <h2 className="text-sm font-semibold text-zinc-200">
                    Editar Informações
                  </h2>
                  <div>
                    <label
                      htmlFor="profile-name"
                      className="mb-1 block text-xs font-medium text-zinc-400"
                    >
                      Nome
                    </label>
                    <input
                      id="profile-name"
                      type="text"
                      required
                      maxLength={255}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="profile-bio"
                      className="mb-1 block text-xs font-medium text-zinc-400"
                    >
                      Bio
                    </label>
                    <textarea
                      id="profile-bio"
                      rows={3}
                      maxLength={400}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Conte um pouco sobre seus temas de estudo..."
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
                    >
                      {saving ? 'Salvando...' : 'Salvar perfil'}
                    </button>
                  </div>
                </form>
              </div>
            </section>

            {/* Achievements Grid */}
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-6">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Trophy className="h-5 w-5 text-amber-400" />
                  <h2 className="text-base font-semibold">Conquistas</h2>
                </div>
                <span className="text-xs text-zinc-400">
                  {profile.achievements.filter((a) => a.unlocked).length} /{' '}
                  {profile.achievements.length} desbloqueadas
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {profile.achievements.map((ach) => (
                  <div
                    key={ach.key}
                    className={`rounded-xl border p-4 transition ${
                      ach.unlocked
                        ? 'border-amber-500/40 bg-amber-500/10'
                        : 'border-zinc-800 bg-zinc-950/60 opacity-70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-zinc-100">
                          {ach.title}
                        </h3>
                        <p className="mt-1 text-xs text-zinc-400">
                          {ach.description}
                        </p>
                      </div>
                      {ach.unlocked ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                      ) : (
                        <Lock className="h-4 w-4 shrink-0 text-zinc-500" />
                      )}
                    </div>
                    <div className="mt-3 flex items-center justify-between text-[11px]">
                      <span className="font-medium text-amber-400">
                        +{ach.xp_reward} XP
                      </span>
                      <span className="text-zinc-400">
                        {ach.progress}/{ach.target}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
