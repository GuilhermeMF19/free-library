import { create } from 'zustand';
import type {
  AssistantCitationDTO,
  AssistantToolResultDTO,
  StudyCardDTO,
} from '../types/api';

export interface AssistantChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: AssistantCitationDTO[];
  toolResults?: AssistantToolResultDTO[];
}

interface StudyState {
  pomodoroRunning: boolean;
  pomodoroTotalSeconds: number;
  pomodoroRemainingSeconds: number;
  pomodoroBookId: string | null;
  pomodoroCompletedBanner: string | null;

  dueCards: StudyCardDTO[];
  chatMessages: AssistantChatMessage[];
  assistantOpen: boolean;
  assistantInitialPrompt: string | null;

  startPomodoro: (minutes: number, bookId?: string | null) => void;
  pausePomodoro: () => void;
  resumePomodoro: () => void;
  resetPomodoro: (minutes?: number) => void;
  tickPomodoro: () => boolean;
  clearCompletedBanner: () => void;

  setDueCards: (cards: StudyCardDTO[]) => void;
  appendChatMessage: (msg: AssistantChatMessage) => void;
  setAssistantOpen: (open: boolean) => void;
  openAssistantWithPrompt: (prompt: string) => void;
  clearAssistantInitialPrompt: () => void;
  resetStore: () => void;
}

const DEFAULT_MINUTES = 25;

export const useStudyStore = create<StudyState>((set, get) => ({
  pomodoroRunning: false,
  pomodoroTotalSeconds: DEFAULT_MINUTES * 60,
  pomodoroRemainingSeconds: DEFAULT_MINUTES * 60,
  pomodoroBookId: null,
  pomodoroCompletedBanner: null,

  dueCards: [],
  chatMessages: [],
  assistantOpen: false,
  assistantInitialPrompt: null,

  startPomodoro: (minutes, bookId = null) => {
    const safeMinutes = Math.max(1, Math.min(180, Math.round(minutes)));
    set({
      pomodoroRunning: true,
      pomodoroTotalSeconds: safeMinutes * 60,
      pomodoroRemainingSeconds: safeMinutes * 60,
      pomodoroBookId: bookId ?? null,
      pomodoroCompletedBanner: null,
    });
  },

  pausePomodoro: () => set({ pomodoroRunning: false }),

  resumePomodoro: () => {
    const { pomodoroRemainingSeconds } = get();
    if (pomodoroRemainingSeconds > 0) {
      set({ pomodoroRunning: true });
    }
  },

  resetPomodoro: (minutes) => {
    const targetMin = minutes ?? Math.max(1, Math.round(get().pomodoroTotalSeconds / 60));
    set({
      pomodoroRunning: false,
      pomodoroTotalSeconds: targetMin * 60,
      pomodoroRemainingSeconds: targetMin * 60,
      pomodoroCompletedBanner: null,
    });
  },

  tickPomodoro: () => {
    const { pomodoroRunning, pomodoroRemainingSeconds } = get();
    if (!pomodoroRunning) return false;
    if (pomodoroRemainingSeconds <= 1) {
      set({
        pomodoroRunning: false,
        pomodoroRemainingSeconds: 0,
      });
      return true;
    }
    set({ pomodoroRemainingSeconds: pomodoroRemainingSeconds - 1 });
    return false;
  },

  clearCompletedBanner: () => set({ pomodoroCompletedBanner: null }),

  setDueCards: (cards) => set({ dueCards: cards }),

  appendChatMessage: (msg) =>
    set((state) => ({ chatMessages: [...state.chatMessages, msg] })),

  setAssistantOpen: (open) => set({ assistantOpen: open }),

  openAssistantWithPrompt: (prompt) =>
    set({ assistantOpen: true, assistantInitialPrompt: prompt }),

  clearAssistantInitialPrompt: () => set({ assistantInitialPrompt: null }),

  resetStore: () =>
    set({
      pomodoroRunning: false,
      pomodoroTotalSeconds: DEFAULT_MINUTES * 60,
      pomodoroRemainingSeconds: DEFAULT_MINUTES * 60,
      pomodoroBookId: null,
      pomodoroCompletedBanner: null,
      dueCards: [],
      chatMessages: [],
      assistantOpen: false,
      assistantInitialPrompt: null,
    }),
}));
