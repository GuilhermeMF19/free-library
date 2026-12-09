import asyncio
import json
import os
from dataclasses import dataclass
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import hash_password
from app.database import async_session_factory, engine
from app.models import Book, BookChunk, Library, RoomItem, Shelf, User
from app.services.chunker import chunk_markdown
from app.services.embeddings import EmbeddingProvider, get_embedding_provider
from app.services.indexer import BookIndexer
from app.services.text import build_portuguese_tsvector

DEMO_PREMIUM_EMAIL = "demo-premium@biblioteca.local"
DEMO_PREMIUM_PASSWORD = os.getenv("DEMO_PREMIUM_PASSWORD", "BibliotecaDemo2026!")
DEMO_PREMIUM_NAME = "Avaliador Premium"
DEMO_LIBRARY_NAME = "Biblioteca Digital de Estudos"
DEMO_ROOM_THEME = "nogueira_classica"
DEMO_LIGHTING_PRESET = "warm_lamp"


@dataclass(frozen=True)
class _DemoBookSeed:
    shelf_index: int
    position_on_shelf: int
    title: str
    spine_color: str
    spine_style: str
    content_md: str


_DEMO_ROOM_ITEMS: tuple[tuple[str, str, str, str], ...] = (
    ("wall_left_1", "bookcase", "classic_walnut", "walnut"),
    ("wall_right_1", "desk", "classic_desk", "walnut"),
    ("wall_right_2", "wall_art", "architectural_print", "brass"),
    ("corner_left", "floor_lamp", "brass_arch", "brass"),
    ("center_floor", "rug", "persian_woven", "burgundy"),
    ("seating", "armchair", "chesterfield", "cognac_leather"),
)

_DEMO_SHELVES: tuple[str, ...] = (
    "Arquitetura & Sistemas",
    "Banco de Dados & Busca",
    "IA Aplicada & Engenharia",
    "Notas & Referências",
)

_DEMO_BOOKS: tuple[_DemoBookSeed, ...] = (
    _DemoBookSeed(
        shelf_index=0,
        position_on_shelf=0,
        title="Arquitetura de Sistemas Distribuídos",
        spine_color="#6b2d26",
        spine_style="classic",
        content_md=(
            "# Fundamentos de Sistemas Distribuídos\n\n"
            "Sistemas distribuídos coordenam múltiplos nós independentes através de uma rede não confiável "
            "para oferecer disponibilidade, tolerância a falhas e escalabilidade horizontal. Ao contrário "
            "de uma aplicação monolítica em um único processo, cada chamada remota introduz latência variável, "
            "perdas parciais de pacotes e partições de rede.\n\n"
            "## Replicação e Consenso com Raft\n\n"
            "Para manter consistência forte entre réplicas, algoritmos de consenso como **Raft** dividem o "
            "problema em eleição de líder, replicação de log e segurança de estado. Apenas o líder aceita "
            "escritas e as propaga via `AppendEntries` até atingir maioria (quórum) antes de confirmar a "
            "transação ao cliente.\n\n"
            "## Idempotência e Backpressure\n\n"
            "Em filas e APIs resilientes, chaves de idempotência garantem que retentativas causadas por "
            "timeouts não dupliquem efeitos colaterais. Combinadas com limites explícitos de concorrência "
            "e *backpressure*, evitam falhas em cascata quando um serviço dependente desacelera."
        ),
    ),
    _DemoBookSeed(
        shelf_index=0,
        position_on_shelf=1,
        title="Observabilidade, Logs e Métricas",
        spine_color="#2d4c3b",
        spine_style="cloth",
        content_md=(
            "# Os Três Pilares da Observabilidade\n\n"
            "Observar um sistema em produção vai além de verificar se o processo está de pé. Logs "
            "estruturados, métricas agregadas e traces distribuídos respondem perguntas distintas sobre "
            "comportamento anômalo, gargalos de CPU e degradação silenciosa de latência.\n\n"
            "## Sinais Dourados e Percentis\n\n"
            "Médias escondem caudas longas que afetam usuários reais. Monitorar os percentis **p95** e "
            "**p99** de latência junto com taxa de erros, tráfego e saturação de memória permite detectar "
            "regressões antes que o serviço atinja exaustão de recursos.\n\n"
            "## OpenTelemetry e Correlação\n\n"
            "Ao propagar um `trace_id` único entre gateway HTTP, workers assíncronos e consultas ao banco "
            "de dados, cada linha de log em JSON passa a apontar exatamente para a requisição e o trecho "
            "de código responsáveis pelo atraso."
        ),
    ),
    _DemoBookSeed(
        shelf_index=1,
        position_on_shelf=0,
        title="PostgreSQL Avançado e Índices GIN",
        spine_color="#243b55",
        spine_style="leather",
        content_md=(
            "# Motores de Busca dentro do PostgreSQL\n\n"
            "O PostgreSQL oferece recursos nativos robustos para busca textual e vetorial sem exigir "
            "infraestrutura separada em aplicações de pequeno e médio porte. Com controle transacional "
            "MVCC, dados relacionais e índices de recuperação permanecem sempre sincronizados.\n\n"
            "## Full-Text Search em Português\n\n"
            "Funções como `to_tsvector('portuguese', texto)` aplicam *stemming* e remoção de *stopwords* "
            "específicas da língua portuguesa, reduzindo palavras flexionadas ao seu radical. Índices "
            "invertidos **GIN** aceleram consultas `@@` mesmo em dezenas de milhares de passagens.\n\n"
            "## Extensão pgvector e Índices HNSW\n\n"
            "A extensão `pgvector` adiciona o tipo `vector(384)` e operadores de distância por cosseno "
            "(`<=>`). O índice **HNSW** constrói um grafo hierárquico navegável em memória para recuperar "
            "vizinhos aproximados em milissegundos com baixo consumo de RAM."
        ),
    ),
    _DemoBookSeed(
        shelf_index=1,
        position_on_shelf=1,
        title="Modelagem de Dados e Transações",
        spine_color="#7a542e",
        spine_style="classic",
        content_md=(
            "# Integridade Relacional e Isolamento\n\n"
            "Uma modelagem relacional cuidadosa protege invariantes de negócio diretamente no esquema do "
            "banco por meio de chaves estrangeiras com `ON DELETE CASCADE`, restrições de unicidade e "
            "valores padrão consistentes.\n\n"
            "## Níveis de Isolamento ACID\n\n"
            "O nível padrão **Read Committed** evita leituras sujas, mas pode expor leituras não repetíveis "
            "em relatórios longos. Quando operações financeiras ou contadores de cota exigem visão "
            "consistente, **Repeatable Read** ou bloqueios explícitos (`SELECT ... FOR UPDATE`) previnem "
            "condições de corrida.\n\n"
            "## Boas Práticas de Migrações\n\n"
            "Alterações evolutivas via Alembic devem separar criação de colunas opcionais, preenchimento "
            "gradual e adição de índices concorrentes para evitar travamentos prolongados em produção."
        ),
    ),
    _DemoBookSeed(
        shelf_index=2,
        position_on_shelf=0,
        title="Busca Híbrida com Embeddings e RRF",
        spine_color="#4c2c4a",
        spine_style="cloth",
        content_md=(
            "# Combinando Busca Lexical e Semântica\n\n"
            "A busca lexical tradicional encontra termos exatos e códigos técnicos com alta precisão, "
            "enquanto embeddings densos capturam sinônimos, paráfrases e intenção conceitual em português. "
            "Unir ambas as abordagens elimina pontos cegos individuais.\n\n"
            "## Chunking Semântico de Markdown\n\n"
            "Antes de gerar vetores, documentos longos são divididos por cabeçalhos (`#`, `##`, `###`) "
            "em blocos coerentes com sobreposição controlada de palavras. Preservar a hierarquia de títulos "
            "em `heading_context` melhora tanto a qualidade da recuperação quanto a exibição de trechos.\n\n"
            "## Reciprocal Rank Fusion (RRF)\n\n"
            "Para fundir pontuações incompatíveis de FTS e similaridade por cosseno, a fórmula "
            "`1 / (k + rank)` com `k = 60` recompensa documentos bem classificados nos dois rankings sem "
            "exigir normalização frágil de escores brutos."
        ),
    ),
    _DemoBookSeed(
        shelf_index=2,
        position_on_shelf=1,
        title="Boas Práticas de APIs com FastAPI",
        spine_color="#384047",
        spine_style="modern",
        content_md=(
            "# Arquitetura Assíncrona em Python 3.12\n\n"
            "FastAPI combina tipagem estática moderna, validação automática com Pydantic v2 e execução "
            "assíncrona sobre ASGI. Manter o *event loop* livre de tarefas CPU-bound bloqueantes é "
            "essencial para preservar responsividade sob baixa contagem de núcleos.\n\n"
            "## Autenticação Segura e Quotas\n\n"
            "Senhas devem ser armazenadas com **Argon2id** e executadas em *thread pool* via "
            "`asyncio.to_thread`. Tokens JWT de curta duração combinados com *refresh tokens* reduzem a "
            "superfície de exposição, enquanto regras de plano são aplicadas na camada de API.\n\n"
            "## Tratamento Estruturado de Erros\n\n"
            "Retornar códigos semânticos claros como `PLAN_LIMIT_REACHED` (HTTP 403) ou `SHELF_NOT_EMPTY` "
            "(HTTP 409) permite que o cliente reaja de forma previsível sem depender de mensagens soltas."
        ),
    ),
)


async def _ensure_demo_user(db: AsyncSession) -> User:
    """Fetch or create the evaluator Premium account idempotently."""
    result = await db.execute(select(User).where(User.email == DEMO_PREMIUM_EMAIL))
    user = result.scalar_one_or_none()
    if user is None:
        password_hash = await asyncio.to_thread(hash_password, DEMO_PREMIUM_PASSWORD)
        user = User(
            email=DEMO_PREMIUM_EMAIL,
            password_hash=password_hash,
            name=DEMO_PREMIUM_NAME,
            plan_tier="premium",
        )
        db.add(user)
        await db.flush()
    elif user.plan_tier != "premium":
        user.plan_tier = "premium"
        await db.flush()
    return user


async def _ensure_demo_library(db: AsyncSession, user: User) -> Library:
    """Fetch or create the public demo library owned by the evaluator account."""
    result = await db.execute(
        select(Library)
        .where(Library.user_id == user.id)
        .order_by(Library.created_at)
    )
    library = result.scalars().first()
    if library is None:
        library = Library(
            user_id=user.id,
            name=DEMO_LIBRARY_NAME,
            room_theme=DEMO_ROOM_THEME,
            lighting_preset=DEMO_LIGHTING_PRESET,
            visibility="public",
        )
        db.add(library)
        await db.flush()
    elif library.visibility != "public":
        library.visibility = "public"
        await db.flush()
    return library


async def _ensure_demo_room_items(
    db: AsyncSession,
    library: Library,
) -> RoomItem:
    """Ensure curated demo furniture and main bookcase exist, returning the bookcase."""
    existing_res = await db.execute(
        select(RoomItem).where(RoomItem.library_id == library.id)
    )
    by_slot = {item.slot_key: item for item in existing_res.scalars().all()}

    for slot_key, item_type, style_variant, finish_variant in _DEMO_ROOM_ITEMS:
        if slot_key not in by_slot:
            item = RoomItem(
                library_id=library.id,
                slot_key=slot_key,
                item_type=item_type,
                style_variant=style_variant,
                finish_variant=finish_variant,
            )
            db.add(item)
            await db.flush()
            by_slot[slot_key] = item

    return by_slot["wall_left_1"]


async def _ensure_demo_shelves(
    db: AsyncSession,
    library: Library,
    bookcase: RoomItem,
) -> dict[int, Shelf]:
    """Ensure the 3 named study shelves exist on the demo bookcase."""
    existing_res = await db.execute(
        select(Shelf)
        .where(Shelf.library_id == library.id)
        .order_by(Shelf.position_index)
    )
    by_index = {shelf.position_index: shelf for shelf in existing_res.scalars().all()}

    for idx, shelf_name in enumerate(_DEMO_SHELVES):
        if idx not in by_index:
            shelf = Shelf(
                library_id=library.id,
                room_item_id=bookcase.id,
                name=shelf_name,
                position_index=idx,
            )
            db.add(shelf)
            await db.flush()
            by_index[idx] = shelf

    return by_index


async def _ensure_fts_chunks_without_embeddings(
    db: AsyncSession,
    book: Book,
) -> None:
    """Create chunk rows for FTS fallback when seeding without an embedding provider."""
    existing_count = (
        await db.execute(
            select(func.count(BookChunk.id)).where(BookChunk.book_id == book.id)
        )
    ).scalar_one()
    if existing_count > 0:
        return

    for chunk in chunk_markdown(book.content_md):
        db.add(
            BookChunk(
                book_id=book.id,
                chunk_index=chunk.chunk_index,
                heading_context=chunk.heading_context,
                content=chunk.content,
                content_tsv=build_portuguese_tsvector(chunk.content),
                embedding=None,
            )
        )


async def seed_demo_data(
    db: AsyncSession,
    provider: EmbeddingProvider | None = None,
) -> dict[str, Any]:
    """Idempotently seed the public demo library, 6 pt-BR study books, and evaluator Premium account."""
    user = await _ensure_demo_user(db)
    library = await _ensure_demo_library(db, user)
    bookcase = await _ensure_demo_room_items(db, library)
    shelves_by_index = await _ensure_demo_shelves(db, library, bookcase)

    existing_books_res = await db.execute(
        select(Book).where(Book.library_id == library.id)
    )
    books_by_title = {book.title: book for book in existing_books_res.scalars().all()}

    books_created = 0
    books_to_index: list[Book] = []

    for spec in _DEMO_BOOKS:
        book = books_by_title.get(spec.title)
        if book is None:
            shelf = shelves_by_index[spec.shelf_index]
            book = Book(
                library_id=library.id,
                shelf_id=shelf.id,
                position_on_shelf=spec.position_on_shelf,
                title=spec.title,
                content_md=spec.content_md,
                spine_color=spec.spine_color,
                spine_style=spec.spine_style,
                source_type="manual",
                visibility="public",
                embedding_status="pending",
                search_tsv=build_portuguese_tsvector(f"{spec.title} {spec.content_md}"),
            )
            db.add(book)
            await db.flush()
            books_by_title[spec.title] = book
            books_created += 1

        if provider is not None and book.embedding_status != "ready":
            books_to_index.append(book)
        elif provider is None:
            await _ensure_fts_chunks_without_embeddings(db, book)

    await db.commit()

    books_indexed = 0
    if provider is not None and books_to_index:
        indexer = BookIndexer(provider=provider)
        for book in books_to_index:
            if await indexer.process_book(db, book.id, provider):
                books_indexed += 1

    return {
        "user_id": str(user.id),
        "email": user.email,
        "plan_tier": user.plan_tier,
        "library_id": str(library.id),
        "visibility": library.visibility,
        "shelves_count": len(shelves_by_index),
        "books_count": len(books_by_title),
        "books_created": books_created,
        "books_indexed": books_indexed,
    }


async def _run_cli() -> None:
    """CLI entrypoint for `python -m app.seed`."""
    provider = get_embedding_provider()
    try:
        async with async_session_factory() as db:
            summary = await seed_demo_data(db, provider=provider)
        print(json.dumps(summary, ensure_ascii=False))
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(_run_cli())
