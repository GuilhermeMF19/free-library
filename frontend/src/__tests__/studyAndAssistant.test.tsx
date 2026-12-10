import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../api/client';
import { App } from '../App';
import { AssistantDrawer } from '../components/AssistantDrawer';
import { PomodoroWidget } from '../components/PomodoroWidget';
import { StudyPage } from '../pages/StudyPage';
import { useLibraryStore } from '../store/useLibraryStore';
import { useStudyStore } from '../store/useStudyStore';
import type { StudyCardDTO } from '../types/api';
import { buildGoogleCalendarReviewUrl } from '../utils/googleCalendarLink';

describe('Bloco 3: Second Brain, Pomodoro, StudyPage & AssistantDrawer', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useStudyStore.getState().resetStore();
    useLibraryStore.setState({
      mode: 'authenticated',
      user: {
        id: 'u1',
        email: 'user@example.com',
        name: 'Estudante',
        plan_tier: 'free',
        created_at: '2026-12-09T00:00:00Z',
        level: 1,
        limits: {
          max_books: 15,
          max_bookcases: 1,
          max_shelves: 4,
          max_furniture_items: 2,
          max_themes: 1,
          allowed_themes: ['nogueira_classica'],
        },
      },
      library: {
        id: 'lib1',
        user_id: 'u1',
        name: 'Minha Biblioteca',
        room_theme: 'nogueira_classica',
        lighting_preset: 'warm_lamp',
        visibility: 'private',
        public_slug: null,
        share_token: null,
        room_items: [],
        shelves: [],
        books: [],
      },
      catalog: null,
      loading: false,
      error: null,
      activeBook: null,
      achievementQueue: [],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('PomodoroWidget starts countdown, pauses/resets and calls completePomodoro at 0', async () => {
    vi.useFakeTimers();
    const completeSpy = vi.spyOn(apiClient, 'completePomodoro').mockResolvedValue({
      id: 'pomo-1',
      book_id: null,
      duration_minutes: 1,
      completed_at: '2026-12-09T12:00:00Z',
      notes: null,
      gamification: {
        xp_gained: 25,
        total_xp: 25,
        level: 1,
        leveled_up: false,
        elo: { key: 'iron', label: 'Ferro', min_level: 1, max_level: 2, color: '#a1a1aa' },
        elo_changed: false,
        current_streak_days: 1,
        newly_unlocked: [],
      },
    });

    useStudyStore.getState().startPomodoro(1);
    render(<PomodoroWidget />);

    // Expand widget and let 2s elapse
    fireEvent.click(screen.getByRole('button', { name: /pomodoro/i }));
    expect(screen.getByText(/01:00/)).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByText(/00:58/)).toBeInTheDocument();

    // Pause and verify it stays paused
    fireEvent.click(screen.getByRole('button', { name: /pausar/i }));
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByText(/00:58/)).toBeInTheDocument();

    // Resume and run to 0
    fireEvent.click(screen.getByRole('button', { name: /retomar/i }));
    await act(async () => {
      vi.advanceTimersByTime(59000);
    });

    expect(completeSpy).toHaveBeenCalledWith({
      duration_minutes: 1,
      book_id: null,
    });
  });

  it('StudyPage hides answer until revealed, submits reviewCard(id, 4) and builds Google Calendar URL', async () => {
    const sampleCard: StudyCardDTO = {
      id: 'card-1',
      book_id: null,
      heading_context: 'Capítulo 1',
      prompt: 'O que é repetição espaçada?',
      answer: 'Técnica de revisar conteúdos em intervalos crescentes.',
      card_type: 'flashcard',
      ease_factor: 2.5,
      interval_days: 0,
      repetitions: 0,
      next_review_at: '2026-12-10T12:00:00Z',
      last_reviewed_at: null,
      created_at: '2026-12-09T12:00:00Z',
    };

    vi.spyOn(apiClient, 'getDueStudyCards').mockResolvedValue([sampleCard]);
    vi.spyOn(apiClient, 'getStudyCards').mockResolvedValue([sampleCard]);
    vi.spyOn(apiClient, 'getPomodoroSummary').mockResolvedValue({
      total_sessions: 2,
      total_minutes: 50,
      week_sessions: 2,
      week_minutes: 50,
    });
    vi.spyOn(apiClient, 'getStudyPreferences').mockResolvedValue({
      pomodoro_focus_min: 25,
      pomodoro_short_break_min: 5,
      pomodoro_long_break_min: 15,
      email_reminders_enabled: false,
      reminder_hour_utc: 12,
    });
    const reviewSpy = vi.spyOn(apiClient, 'reviewStudyCard').mockResolvedValue({
      card: { ...sampleCard, repetitions: 1, interval_days: 1 },
      gamification: {
        xp_gained: 15,
        total_xp: 15,
        level: 1,
        leveled_up: false,
        elo: { key: 'iron', label: 'Ferro', min_level: 1, max_level: 2, color: '#a1a1aa' },
        elo_changed: false,
        current_streak_days: 1,
        newly_unlocked: [],
      },
    });

    const calUrl = buildGoogleCalendarReviewUrl(sampleCard);
    expect(calUrl).toContain('https://calendar.google.com/calendar/render?action=TEMPLATE');

    render(
      <MemoryRouter>
        <StudyPage />
      </MemoryRouter>,
    );

    const prompts = await screen.findAllByText('O que é repetição espaçada?');
    expect(prompts.length).toBeGreaterThanOrEqual(1);
    expect(
      screen.queryByText('Técnica de revisar conteúdos em intervalos crescentes.'),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /revelar resposta/i }));
    expect(
      screen.getByText('Técnica de revisar conteúdos em intervalos crescentes.'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^bom/i }));
    await waitFor(() => {
      expect(reviewSpy).toHaveBeenCalledWith('card-1', 4);
    });
  });

  it('AssistantDrawer sends message, shows citations and triggers startPomodoro on START_POMODORO action', async () => {
    const chatSpy = vi.spyOn(apiClient, 'assistantChat').mockResolvedValue({
      reply: 'Pomodoro de 25 minutos iniciado!',
      citations: [
        {
          book_id: 'book-1',
          title: 'Neurociência do Aprendizado',
          heading_context: 'Foco',
          highlight: 'Sessões de 25 minutos otimizam a atenção.',
          score: 0.91,
        },
      ],
      tool_results: [],
      client_action: {
        type: 'START_POMODORO',
        minutes: 25,
        book_id: null,
      },
    });

    render(<AssistantDrawer open={true} onClose={() => {}} />);

    const input = screen.getByPlaceholderText(/pergunte sobre seus livros/i);
    fireEvent.change(input, { target: { value: 'Inicie um Pomodoro de 25m' } });
    fireEvent.submit(input.closest('form')!);

    expect(await screen.findByText('Pomodoro de 25 minutos iniciado!')).toBeInTheDocument();
    expect(screen.getByText('Neurociência do Aprendizado')).toBeInTheDocument();
    expect(chatSpy).toHaveBeenCalled();

    const state = useStudyStore.getState();
    expect(state.pomodoroRunning).toBe(true);
    expect(state.pomodoroTotalSeconds).toBe(25 * 60);
  });

  it('hides PomodoroWidget and AssistantDrawer in shared_readonly mode', async () => {
    vi.spyOn(useLibraryStore.getState(), 'loadSharedLibrary').mockResolvedValue(undefined);
    useLibraryStore.setState({ mode: 'shared_readonly' });

    render(
      <MemoryRouter initialEntries={['/b/demo-slug']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('pomodoro-widget')).not.toBeInTheDocument();
    expect(screen.queryByTestId('assistant-toggle-button')).not.toBeInTheDocument();
  });
});
