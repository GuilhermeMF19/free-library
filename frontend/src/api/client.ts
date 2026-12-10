import type {
  AssistantChatResponseDTO,
  BookCreatePayload,
  BookDetailDTO,
  BookSummaryDTO,
  BookUpdatePayload,
  CatalogPayload,
  LibraryPayload,
  LibraryThemeUpdatePayload,
  LibraryVisibilityUpdatePayload,
  LoginPayload,
  PlanLimitError,
  PlanTier,
  PomodoroSessionDTO,
  PomodoroSummaryDTO,
  ProfileResponse,
  ProfileUpdatePayload,
  RegisterPayload,
  RoomSlotUpsertPayload,
  SearchResponseDTO,
  ShelfDTO,
  ShelfNotEmptyError,
  StudyCardDTO,
  StudyPreferencesDTO,
  StudyReviewResponseDTO,
  TokenResponse,
  UserProfile,
} from '../types/api';

const ACCESS_TOKEN_KEY = 'biblioteca_access_token';
const REFRESH_TOKEN_KEY = 'biblioteca_refresh_token';

export class ApiError extends Error {
  status: number;
  code?: string;
  detail?: string;
  payload: unknown;

  constructor(message: string, status: number, payload: unknown = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
    if (payload && typeof payload === 'object') {
      const record = payload as Record<string, unknown>;
      if (typeof record.code === 'string') this.code = record.code;
      if (typeof record.detail === 'string') {
        this.detail = record.detail;
      } else if (Array.isArray(record.detail) && record.detail.length > 0) {
        const first = record.detail[0] as Record<string, unknown> | undefined;
        if (first && typeof first.msg === 'string') {
          this.detail = first.msg;
        }
      }
    }
  }
}

export function isPlanLimitError(
  err: unknown,
): err is ApiError & { payload: PlanLimitError } {
  return (
    err instanceof ApiError &&
    err.status === 403 &&
    err.code === 'PLAN_LIMIT_REACHED'
  );
}

export function isShelfNotEmptyError(
  err: unknown,
): err is ApiError & { payload: ShelfNotEmptyError } {
  return (
    err instanceof ApiError &&
    err.status === 409 &&
    err.code === 'SHELF_NOT_EMPTY'
  );
}

function readStorage(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (value === null) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota or sandbox errors
  }
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  auth?: boolean;
  body?: unknown;
  _retried?: boolean;
}

class ApiClient {
  private accessToken: string | null = readStorage(ACCESS_TOKEN_KEY);
  private refreshToken: string | null = readStorage(REFRESH_TOKEN_KEY);
  private refreshPromise: Promise<TokenResponse> | null = null;
  private authFailureHandler: (() => void) | null = null;

  getAccessToken(): string | null {
    return this.accessToken ?? readStorage(ACCESS_TOKEN_KEY);
  }

  getRefreshToken(): string | null {
    return this.refreshToken ?? readStorage(REFRESH_TOKEN_KEY);
  }

  setTokens(accessToken: string, refreshToken: string): void {
    this.accessToken = accessToken;
    this.refreshToken = refreshToken;
    writeStorage(ACCESS_TOKEN_KEY, accessToken);
    writeStorage(REFRESH_TOKEN_KEY, refreshToken);
  }

  clearTokens(): void {
    this.accessToken = null;
    this.refreshToken = null;
    writeStorage(ACCESS_TOKEN_KEY, null);
    writeStorage(REFRESH_TOKEN_KEY, null);
  }

  onAuthFailure(handler: (() => void) | null): void {
    this.authFailureHandler = handler;
  }

  private async refreshTokensLocked(): Promise<TokenResponse> {
    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    const token = this.getRefreshToken();
    if (!token) {
      throw new ApiError('Sessão expirada', 401, { detail: 'No refresh token' });
    }

    this.refreshPromise = this.request<TokenResponse>('/api/auth/refresh', {
      method: 'POST',
      auth: false,
      body: { refresh_token: token },
      _retried: true,
    })
      .then((res) => {
        this.setTokens(res.access_token, res.refresh_token);
        return res;
      })
      .finally(() => {
        this.refreshPromise = null;
      });

    return this.refreshPromise;
  }

  private async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const { auth = true, body, headers: extraHeaders, _retried = false, ...rest } = options;

    const headers = new Headers(extraHeaders);
    const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

    if (!isFormData && body !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    if (auth) {
      const token = this.getAccessToken();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
    }

    const requestBody: BodyInit | undefined =
      body === undefined
        ? undefined
        : isFormData
          ? (body as FormData)
          : JSON.stringify(body);

    const response = await fetch(path, {
      ...rest,
      headers,
      body: requestBody,
    });

    if (response.status === 401 && auth && !_retried && this.getRefreshToken()) {
      try {
        await this.refreshTokensLocked();
        return this.request<T>(path, { ...options, _retried: true });
      } catch (refreshError) {
        this.clearTokens();
        this.authFailureHandler?.();
        throw refreshError;
      }
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const text = await response.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { detail: text };
      }
    }

    if (!response.ok) {
      const detail =
        parsed && typeof parsed === 'object' && 'detail' in parsed
          ? String((parsed as Record<string, unknown>).detail)
          : `HTTP ${response.status}`;
      throw new ApiError(detail, response.status, parsed);
    }

    return parsed as T;
  }

  // Auth
  async register(payload: RegisterPayload): Promise<TokenResponse> {
    const res = await this.request<TokenResponse>('/api/auth/register', {
      method: 'POST',
      auth: false,
      body: payload,
    });
    this.setTokens(res.access_token, res.refresh_token);
    return res;
  }

  async login(payload: LoginPayload): Promise<TokenResponse> {
    const res = await this.request<TokenResponse>('/api/auth/login', {
      method: 'POST',
      auth: false,
      body: payload,
    });
    this.setTokens(res.access_token, res.refresh_token);
    return res;
  }

  async refresh(refreshToken: string): Promise<TokenResponse> {
    const res = await this.request<TokenResponse>('/api/auth/refresh', {
      method: 'POST',
      auth: false,
      body: { refresh_token: refreshToken },
      _retried: true,
    });
    this.setTokens(res.access_token, res.refresh_token);
    return res;
  }

  async getMe(): Promise<UserProfile> {
    return this.request<UserProfile>('/api/auth/me', { method: 'GET' });
  }

  async switchDemoPlan(planTier: PlanTier): Promise<UserProfile> {
    return this.request<UserProfile>('/api/auth/demo-plan', {
      method: 'POST',
      body: { plan_tier: planTier },
    });
  }

  // Catalog & Demo (Public)
  async getCatalog(): Promise<CatalogPayload> {
    return this.request<CatalogPayload>('/api/catalog', {
      method: 'GET',
      auth: false,
    });
  }

  async getDemoLibrary(): Promise<LibraryPayload> {
    return this.request<LibraryPayload>('/api/demo/library', {
      method: 'GET',
      auth: false,
    });
  }

  async getDemoBook(bookId: string): Promise<BookDetailDTO> {
    return this.request<BookDetailDTO>(`/api/demo/books/${encodeURIComponent(bookId)}`, {
      method: 'GET',
      auth: false,
    });
  }

  async searchDemo(query: string, limit = 12): Promise<SearchResponseDTO> {
    const params = new URLSearchParams({ q: query, limit: String(limit) });
    return this.request<SearchResponseDTO>(`/api/demo/search?${params.toString()}`, {
      method: 'GET',
      auth: false,
    });
  }

  // Authenticated Library & Shelves
  async getMyLibrary(): Promise<LibraryPayload> {
    return this.request<LibraryPayload>('/api/library', { method: 'GET' });
  }

  async updateLibraryTheme(payload: LibraryThemeUpdatePayload): Promise<LibraryPayload> {
    return this.request<LibraryPayload>('/api/library/theme', {
      method: 'PATCH',
      body: payload,
    });
  }

  async updateLibraryVisibility(
    payload: LibraryVisibilityUpdatePayload,
  ): Promise<LibraryPayload> {
    return this.request<LibraryPayload>('/api/library/visibility', {
      method: 'PATCH',
      body: payload,
    });
  }

  // Shared Read-Only (Public / Unlisted)
  async getSharedLibraryBySlug(slug: string): Promise<LibraryPayload> {
    return this.request<LibraryPayload>(
      `/api/shared/slug/${encodeURIComponent(slug)}`,
      { method: 'GET', auth: false },
    );
  }

  async getSharedBookBySlug(slug: string, bookId: string): Promise<BookDetailDTO> {
    return this.request<BookDetailDTO>(
      `/api/shared/slug/${encodeURIComponent(slug)}/books/${encodeURIComponent(bookId)}`,
      { method: 'GET', auth: false },
    );
  }

  async searchSharedBySlug(
    slug: string,
    query: string,
    limit = 12,
  ): Promise<SearchResponseDTO> {
    const params = new URLSearchParams({ q: query, limit: String(limit) });
    return this.request<SearchResponseDTO>(
      `/api/shared/slug/${encodeURIComponent(slug)}/search?${params.toString()}`,
      { method: 'GET', auth: false },
    );
  }

  async getSharedLibraryByToken(token: string): Promise<LibraryPayload> {
    return this.request<LibraryPayload>(
      `/api/shared/token/${encodeURIComponent(token)}`,
      { method: 'GET', auth: false },
    );
  }

  async getSharedBookByToken(token: string, bookId: string): Promise<BookDetailDTO> {
    return this.request<BookDetailDTO>(
      `/api/shared/token/${encodeURIComponent(token)}/books/${encodeURIComponent(bookId)}`,
      { method: 'GET', auth: false },
    );
  }

  async searchSharedByToken(
    token: string,
    query: string,
    limit = 12,
  ): Promise<SearchResponseDTO> {
    const params = new URLSearchParams({ q: query, limit: String(limit) });
    return this.request<SearchResponseDTO>(
      `/api/shared/token/${encodeURIComponent(token)}/search?${params.toString()}`,
      { method: 'GET', auth: false },
    );
  }

  async upsertRoomSlot(
    slotKey: string,
    payload: RoomSlotUpsertPayload,
  ): Promise<LibraryPayload> {
    return this.request<LibraryPayload>(
      `/api/library/slots/${encodeURIComponent(slotKey)}`,
      {
        method: 'PUT',
        body: payload,
      },
    );
  }

  async deleteRoomSlot(slotKey: string): Promise<LibraryPayload> {
    return this.request<LibraryPayload>(
      `/api/library/slots/${encodeURIComponent(slotKey)}`,
      {
        method: 'DELETE',
      },
    );
  }

  async renameShelf(shelfId: string, name: string): Promise<ShelfDTO> {
    return this.request<ShelfDTO>(`/api/shelves/${encodeURIComponent(shelfId)}`, {
      method: 'PATCH',
      body: { name },
    });
  }

  async updateShelf(
    shelfId: string,
    payload: { name?: string; room_item_id?: string; position_index?: number },
  ): Promise<ShelfDTO> {
    return this.request<ShelfDTO>(`/api/shelves/${encodeURIComponent(shelfId)}`, {
      method: 'PATCH',
      body: payload,
    });
  }

  // Authenticated Books & Search
  async listBooks(shelfId?: string): Promise<BookSummaryDTO[]> {
    const query = shelfId ? `?${new URLSearchParams({ shelf_id: shelfId }).toString()}` : '';
    return this.request<BookSummaryDTO[]>(`/api/books${query}`, { method: 'GET' });
  }

  async getBook(bookId: string): Promise<BookDetailDTO> {
    return this.request<BookDetailDTO>(`/api/books/${encodeURIComponent(bookId)}`, {
      method: 'GET',
    });
  }

  async createBook(payload: BookCreatePayload): Promise<BookDetailDTO> {
    return this.request<BookDetailDTO>('/api/books', {
      method: 'POST',
      body: payload,
    });
  }

  async updateBook(bookId: string, payload: BookUpdatePayload): Promise<BookDetailDTO> {
    return this.request<BookDetailDTO>(`/api/books/${encodeURIComponent(bookId)}`, {
      method: 'PATCH',
      body: payload,
    });
  }

  async deleteBook(bookId: string): Promise<void> {
    return this.request<void>(`/api/books/${encodeURIComponent(bookId)}`, {
      method: 'DELETE',
    });
  }

  async importBook(formData: FormData): Promise<BookDetailDTO> {
    return this.request<BookDetailDTO>('/api/books/import', {
      method: 'POST',
      body: formData,
    });
  }

  async searchLibrary(query: string, limit = 12): Promise<SearchResponseDTO> {
    const params = new URLSearchParams({ q: query, limit: String(limit) });
    return this.request<SearchResponseDTO>(`/api/search?${params.toString()}`, {
      method: 'GET',
    });
  }

  // Profile & Gamification
  async getProfile(): Promise<ProfileResponse> {
    return this.request<ProfileResponse>('/api/profile', { method: 'GET' });
  }

  async updateProfile(payload: ProfileUpdatePayload): Promise<ProfileResponse> {
    return this.request<ProfileResponse>('/api/profile', {
      method: 'PATCH',
      body: payload,
    });
  }

  async uploadAvatar(file: File): Promise<ProfileResponse> {
    const formData = new FormData();
    formData.append('file', file);
    return this.request<ProfileResponse>('/api/profile/avatar', {
      method: 'POST',
      body: formData,
    });
  }

  async deleteAvatar(): Promise<ProfileResponse> {
    return this.request<ProfileResponse>('/api/profile/avatar', {
      method: 'DELETE',
    });
  }

  // Second Brain: Study, Pomodoro & Spaced Repetition
  async completePomodoro(payload: {
    duration_minutes: number;
    book_id?: string | null;
    notes?: string | null;
  }): Promise<PomodoroSessionDTO> {
    return this.request<PomodoroSessionDTO>('/api/study/pomodoro', {
      method: 'POST',
      body: payload,
    });
  }

  async getPomodoroSummary(): Promise<PomodoroSummaryDTO> {
    return this.request<PomodoroSummaryDTO>('/api/study/pomodoro/summary', {
      method: 'GET',
    });
  }

  async getStudyCards(): Promise<StudyCardDTO[]> {
    return this.request<StudyCardDTO[]>('/api/study/cards', { method: 'GET' });
  }

  async getDueStudyCards(): Promise<StudyCardDTO[]> {
    return this.request<StudyCardDTO[]>('/api/study/cards/due', { method: 'GET' });
  }

  async createStudyCard(payload: {
    book_id?: string | null;
    heading_context?: string | null;
    prompt: string;
    answer: string;
    card_type?: 'flashcard' | 'open_question';
  }): Promise<StudyCardDTO> {
    return this.request<StudyCardDTO>('/api/study/cards', {
      method: 'POST',
      body: payload,
    });
  }

  async deleteStudyCard(cardId: string): Promise<void> {
    return this.request<void>(`/api/study/cards/${encodeURIComponent(cardId)}`, {
      method: 'DELETE',
    });
  }

  async reviewStudyCard(
    cardId: string,
    quality: number,
  ): Promise<StudyReviewResponseDTO> {
    return this.request<StudyReviewResponseDTO>(
      `/api/study/cards/${encodeURIComponent(cardId)}/review`,
      {
        method: 'POST',
        body: { quality },
      },
    );
  }

  async downloadCardIcs(cardId: string, _retried = false): Promise<Blob> {
    const token = this.getAccessToken();
    const res = await fetch(
      `/api/study/cards/${encodeURIComponent(cardId)}/calendar.ics`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      },
    );
    if (res.status === 401 && !_retried && this.getRefreshToken()) {
      await this.refreshTokensLocked();
      return this.downloadCardIcs(cardId, true);
    }
    if (!res.ok) {
      throw new Error('Falha ao baixar arquivo .ics');
    }
    return res.blob();
  }

  async getStudyPreferences(): Promise<StudyPreferencesDTO> {
    return this.request<StudyPreferencesDTO>('/api/study/preferences', {
      method: 'GET',
    });
  }

  async updateStudyPreferences(
    payload: Partial<StudyPreferencesDTO>,
  ): Promise<StudyPreferencesDTO> {
    return this.request<StudyPreferencesDTO>('/api/study/preferences', {
      method: 'PATCH',
      body: payload,
    });
  }

  // Free AI Assistant
  async assistantChat(payload: {
    message: string;
    book_id?: string | null;
    history?: { role: 'user' | 'assistant'; content: string }[];
  }): Promise<AssistantChatResponseDTO> {
    return this.request<AssistantChatResponseDTO>('/api/assistant/chat', {
      method: 'POST',
      body: payload,
    });
  }

  async generateBookCards(
    bookId: string,
    count = 3,
  ): Promise<{ cards: StudyCardDTO[] }> {
    return this.request<{ cards: StudyCardDTO[] }>(
      `/api/assistant/books/${encodeURIComponent(bookId)}/generate-cards`,
      {
        method: 'POST',
        body: { count },
      },
    );
  }
}

export const apiClient = new ApiClient();
