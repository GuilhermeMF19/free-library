from dataclasses import dataclass


@dataclass(frozen=True)
class EloTierInfo:
    """Visual and progression metadata for an Elo rank."""

    key: str
    label: str
    min_level: int
    max_level: int | None
    color: str


@dataclass(frozen=True)
class AchievementDefinition:
    """Static definition of an unlockable gamification achievement."""

    key: str
    title: str
    description: str
    xp_reward: int
    icon: str
    category: str
    target_count: int = 1


ELO_TIERS: tuple[EloTierInfo, ...] = (
    EloTierInfo(key="iron", label="Ferro", min_level=1, max_level=4, color="#71717a"),
    EloTierInfo(key="bronze", label="Bronze", min_level=5, max_level=9, color="#b45309"),
    EloTierInfo(key="silver", label="Prata", min_level=10, max_level=14, color="#cbd5e1"),
    EloTierInfo(key="gold", label="Ouro", min_level=15, max_level=19, color="#eab308"),
    EloTierInfo(key="platinum", label="Platina", min_level=20, max_level=24, color="#22d3ee"),
    EloTierInfo(key="diamond", label="Diamante", min_level=25, max_level=29, color="#60a5fa"),
    EloTierInfo(key="master", label="Mestre", min_level=30, max_level=None, color="#c084fc"),
)

ACHIEVEMENTS: tuple[AchievementDefinition, ...] = (
    AchievementDefinition(
        key="first_book",
        title="Primeiro Passo",
        description="Criar ou importar o primeiro livro.",
        xp_reward=100,
        icon="book-open",
        category="library",
        target_count=1,
    ),
    AchievementDefinition(
        key="collector_5",
        title="Colecionador Iniciante",
        description="Acumular 5 livros na biblioteca.",
        xp_reward=250,
        icon="library",
        category="library",
        target_count=5,
    ),
    AchievementDefinition(
        key="collector_15",
        title="Curador Dedicado",
        description="Acumular 15 livros na biblioteca.",
        xp_reward=500,
        icon="books",
        category="library",
        target_count=15,
    ),
    AchievementDefinition(
        key="customizer",
        title="Arquiteto do Saber",
        description="Personalizar tema ou móvel da biblioteca.",
        xp_reward=100,
        icon="palette",
        category="customization",
        target_count=1,
    ),
    AchievementDefinition(
        key="knowledge_sharer",
        title="Farol do Conhecimento",
        description="Compartilhar a biblioteca (pública ou por link).",
        xp_reward=150,
        icon="share-2",
        category="social",
        target_count=1,
    ),
    AchievementDefinition(
        key="profile_ready",
        title="Identidade Definida",
        description="Adicionar foto de perfil e bio.",
        xp_reward=100,
        icon="user-check",
        category="profile",
        target_count=1,
    ),
    AchievementDefinition(
        key="streak_3",
        title="Ritmo Constante",
        description="Manter 3 dias consecutivos de atividade.",
        xp_reward=200,
        icon="flame",
        category="streak",
        target_count=3,
    ),
    AchievementDefinition(
        key="streak_7",
        title="Hábito Inabalável",
        description="Manter 7 dias consecutivos de atividade.",
        xp_reward=500,
        icon="zap",
        category="streak",
        target_count=7,
    ),
    AchievementDefinition(
        key="pomodoro_1",
        title="Foco Inicial",
        description="Concluir a primeira sessão Pomodoro.",
        xp_reward=100,
        icon="timer",
        category="study",
        target_count=1,
    ),
    AchievementDefinition(
        key="pomodoro_10",
        title="Mestre do Foco",
        description="Concluir 10 sessões Pomodoro.",
        xp_reward=400,
        icon="clock",
        category="study",
        target_count=10,
    ),
    AchievementDefinition(
        key="review_10",
        title="Memória Afiada",
        description="Concluir 10 revisões espaçadas.",
        xp_reward=250,
        icon="brain",
        category="study",
        target_count=10,
    ),
    AchievementDefinition(
        key="review_50",
        title="Erudito Incansável",
        description="Concluir 50 revisões espaçadas.",
        xp_reward=600,
        icon="sparkles",
        category="study",
        target_count=50,
    ),
)

ACHIEVEMENTS_BY_KEY: dict[str, AchievementDefinition] = {
    a.key: a for a in ACHIEVEMENTS
}

EVENT_BASE_XP: dict[str, int] = {
    "book_created": 25,
    "book_imported": 35,
    "customizer": 20,
    "library_shared": 25,
    "profile_completed": 20,
    "pomodoro_completed": 30,
    "review_completed": 15,
    "flashcard_created": 10,
}
