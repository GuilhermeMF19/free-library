import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { EloBadge } from '../components/EloBadge';
import { AchievementToast } from '../components/AchievementToast';
import { ProfilePage } from '../pages/ProfilePage';
import { apiClient } from '../api/client';
import { useLibraryStore } from '../store/useLibraryStore';
import type { ProfileResponse } from '../types/api';

const mockProfile: ProfileResponse = {
  id: 'u-1',
  email: 'leitor@example.com',
  name: 'Guilherme',
  bio: 'Apaixonado por arquitetura.',
  avatar_url: null,
  plan_tier: 'free',
  created_at: '2026-12-09T00:00:00Z',
  stats: {
    xp: 250,
    level: 2,
    current_level_xp: 100,
    next_level_xp: 400,
    elo: {
      key: 'iron',
      label: 'Ferro',
      min_level: 1,
      max_level: 4,
      color: '#71717a',
    },
    current_streak_days: 2,
    longest_streak_days: 4,
    last_activity_date: '2026-12-09',
    total_books_created: 3,
    total_pomodoros_completed: 1,
    total_reviews_completed: 5,
  },
  achievements: [
    {
      key: 'first_book',
      title: 'Primeiro Passo',
      description: 'Criar ou importar o primeiro livro.',
      xp_reward: 100,
      icon: 'book-open',
      category: 'library',
      unlocked: true,
      unlocked_at: '2026-12-09T10:00:00Z',
      progress: 1,
      target: 1,
    },
    {
      key: 'collector_5',
      title: 'Colecionador Iniciante',
      description: 'Acumular 5 livros na biblioteca.',
      xp_reward: 250,
      icon: 'library',
      category: 'library',
      unlocked: false,
      unlocked_at: null,
      progress: 3,
      target: 5,
    },
  ],
};

describe('EloBadge', () => {
  it('renders distinct label and style for each Elo tier', () => {
    const tiers = [
      { key: 'iron', label: 'Ferro', level: 1 },
      { key: 'gold', label: 'Ouro', level: 15 },
      { key: 'platinum', label: 'Platina', level: 20 },
      { key: 'diamond', label: 'Diamante', level: 25 },
      { key: 'master', label: 'Mestre', level: 30 },
    ] as const;

    const classes: string[] = [];
    for (const tier of tiers) {
      const { container, unmount } = render(
        <EloBadge
          elo={{
            key: tier.key,
            label: tier.label,
            min_level: tier.level,
            max_level: null,
            color: '#fff',
          }}
          level={tier.level}
        />,
      );
      expect(screen.getByText(new RegExp(tier.label, 'i'))).toBeInTheDocument();
      expect(screen.getByText(new RegExp(`Nv\\.?\\s*${tier.level}`, 'i'))).toBeInTheDocument();
      classes.push(container.firstElementChild?.className ?? '');
      unmount();
    }

    // Ensure styles are distinct across tiers
    expect(new Set(classes).size).toBe(tiers.length);
  });
});

describe('AchievementToast', () => {
  it('displays unlocked achievement title and dismisses on click', () => {
    const onDismiss = vi.fn();
    render(
      <AchievementToast
        achievement={mockProfile.achievements[0]}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByText('Primeiro Passo')).toBeInTheDocument();
    expect(screen.getByText(/\+100 XP/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /fechar/i }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe('ProfilePage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useLibraryStore.setState({
      mode: 'authenticated',
      user: {
        id: 'u-1',
        email: 'leitor@example.com',
        name: 'Guilherme',
        avatar_url: null,
        level: 2,
        elo: mockProfile.stats.elo,
        plan_tier: 'free',
        created_at: '2026-12-09T00:00:00Z',
        limits: {
          max_books: 15,
          max_bookcases: 1,
          max_shelves: 3,
          max_furniture_items: 3,
          max_themes: 2,
          allowed_themes: ['classic_mahogany', 'minimal_white'],
        },
      },
    });
  });

  it('displays level, XP bar, streak, achievements, and updates profile via apiClient', async () => {
    vi.spyOn(apiClient, 'getProfile').mockResolvedValue(mockProfile);
    const updateSpy = vi.spyOn(apiClient, 'updateProfile').mockResolvedValue({
      ...mockProfile,
      name: 'Guilherme M.',
      bio: 'Nova bio de estudo',
    });

    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('Guilherme')).toBeInTheDocument();
    });

    expect(screen.getByText(/^250\s*XP$/i)).toBeInTheDocument();
    expect(screen.getByText(/2 dias/i)).toBeInTheDocument();
    expect(screen.getByText('Primeiro Passo')).toBeInTheDocument();
    expect(screen.getByText('Colecionador Iniciante')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Nome/i), {
      target: { value: 'Guilherme M.' },
    });
    fireEvent.change(screen.getByLabelText(/Bio/i), {
      target: { value: 'Nova bio de estudo' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Salvar perfil/i }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith({
        name: 'Guilherme M.',
        bio: 'Nova bio de estudo',
      });
    });
  });

  it('shows friendly error before uploading avatar larger than 2 MB', async () => {
    vi.spyOn(apiClient, 'getProfile').mockResolvedValue(mockProfile);
    const uploadSpy = vi.spyOn(apiClient, 'uploadAvatar');

    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('Guilherme')).toBeInTheDocument();
    });

    const bigFile = new File([new Uint8Array(2_097_152 + 10)], 'huge.png', {
      type: 'image/png',
    });
    const input = screen.getByTestId('avatar-file-input');
    fireEvent.change(input, { target: { files: [bigFile] } });

    await waitFor(() => {
      expect(screen.getByText(/2 MB/i)).toBeInTheDocument();
    });
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  it('rejects whitespace-only name without calling updateProfile', async () => {
    vi.spyOn(apiClient, 'getProfile').mockResolvedValue(mockProfile);
    const updateSpy = vi.spyOn(apiClient, 'updateProfile');

    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('Guilherme')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Nome/i), {
      target: { value: '   ' },
    });
    fireEvent.submit(screen.getByRole('button', { name: /Salvar perfil/i }).closest('form')!);

    await waitFor(() => {
      expect(screen.getByText(/não pode ficar em branco/i)).toBeInTheDocument();
    });
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('shows loading state instead of login prompt while store is initializing', () => {
    useLibraryStore.setState({ mode: 'demo', loading: true, user: null });

    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );

    expect(screen.getByText(/Carregando perfil/i)).toBeInTheDocument();
    expect(screen.queryByText(/Entre na sua conta/i)).not.toBeInTheDocument();
  });
});
