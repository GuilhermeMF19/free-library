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

DEMO_SANDBOX_EMAIL = "demo-sandbox@biblioteca.local"
DEMO_SANDBOX_NAME = "Visitante Demo"
ADMIN_EMAIL = os.getenv(
    "ADMIN_EMAIL", os.getenv("DEMO_PREMIUM_EMAIL", "demo-premium@biblioteca.local")
)
ADMIN_PASSWORD = os.getenv(
    "ADMIN_PASSWORD", os.getenv("DEMO_PREMIUM_PASSWORD", "BibliotecaDemo2026!")
)
ADMIN_NAME = "Administrador"
DEMO_PREMIUM_EMAIL = ADMIN_EMAIL
DEMO_PREMIUM_PASSWORD = ADMIN_PASSWORD
DEMO_LIBRARY_NAME = "Biblioteca de Estudos Gerais"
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
    ("corner_left", "floor_lamp", "brass_arch", "brass"),
)

_DEMO_SHELVES: tuple[str, ...] = (
    "Ciências & Saúde",
    "História & Sociedade",
    "Filosofia & Lógica",
    "Notas & Cotidiano",
)

_DEMO_BOOKS: tuple[_DemoBookSeed, ...] = (
    _DemoBookSeed(
        shelf_index=0,
        position_on_shelf=0,
        title="Sono, Memória e Aprendizado",
        spine_color="#6b2d26",
        spine_style="classic",
        content_md=(
            "# Consolidação da Memória Durante o Sono\n\n"
            "Dormir não é um estado passivo de desligamento cerebral. Durante a noite, o hipocampo e o "
            "neocórtex dialogam continuamente para transferir memórias recentes e frágeis para redes "
            "corticais de longo prazo, fortalecendo sinapses relevantes.\n\n"
            "## Fases NREM e REM\n\n"
            "O sono de ondas lentas (**NREM**) favorece a consolidação de fatos declarativos, vocabulário "
            "e conceitos estudados ao longo do dia. Já o sono **REM** integra associações criativas, "
            "regulação emocional e habilidades procedurais.\n\n"
            "## Revisão Espaçada e Higiene do Sono\n\n"
            "Distribuir sessões curtas de estudo ao longo da semana, intercaladas por noites regulares de "
            "descanso sem telas antes de deitar, supera com folga maratonas exaustivas de véspera."
        ),
    ),
    _DemoBookSeed(
        shelf_index=0,
        position_on_shelf=1,
        title="Notas de Biologia Celular",
        spine_color="#2d4c3b",
        spine_style="cloth",
        content_md=(
            "# A Célula como Unidade Viva\n\n"
            "Toda forma de vida conhecida organiza suas reações químicas essenciais dentro de compartimentos "
            "delimitados por membranas lipídicas seletivas. Essa barreira permite manter gradientes iônicos "
            "e concentrar enzimas sem dispersão no ambiente.\n\n"
            "## Mitocôndrias e Produção de Energia\n\n"
            "As **mitocôndrias** convertem nutrientes em **ATP** por meio da fosforilação oxidativa. Seu "
            "DNA circular próprio apoia a teoria endossimbiótica, segundo a qual organelas evoluíram a partir "
            "de bactérias incorporadas há bilhões de anos.\n\n"
            "## Expressão Gênica e Proteínas\n\n"
            "Do núcleo ao ribossomo, a transcrição em RNA mensageiro e a tradução em cadeias polipeptídicas "
            "determinam a estrutura, o transporte e a sinalização de cada tecido."
        ),
    ),
    _DemoBookSeed(
        shelf_index=1,
        position_on_shelf=0,
        title="Resumo de História Antiga",
        spine_color="#243b55",
        spine_style="leather",
        content_md=(
            "# Das Primeiras Cidades aos Impérios do Mediterrâneo\n\n"
            "A revolução agrícola no Crescente Fértil permitiu excedentes alimentares, sedentarização e o "
            "surgimento da escrita cuneiforme na Mesopotâmia e dos hieróglifos às margens do Nilo. "
            "Sistemas de irrigação exigiram coordenação coletiva e leis registradas.\n\n"
            "## Atenas e a Pólis Grega\n\n"
            "Entre os séculos VI e IV a.C., cidades-estado gregas experimentaram formas inéditas de debate "
            "cívico, filosofia natural e teatro trágico, estabelecendo referências duradouras para a "
            "retórica e a participação política.\n\n"
            "## República e Império Romano\n\n"
            "A engenharia de estradas, aquedutos e o direito civil romano integraram províncias da "
            "Península Ibérica ao Oriente Próximo, moldando línguas e instituições por séculos."
        ),
    ),
    _DemoBookSeed(
        shelf_index=2,
        position_on_shelf=0,
        title="Caderno de Filosofia Estoica",
        spine_color="#7a542e",
        spine_style="classic",
        content_md=(
            "# A Dicotomia do Controle\n\n"
            "Para Epicteto, Sêneca e Marco Aurélio, a serenidade começa ao distinguir claramente aquilo que "
            "depende das nossas escolhas — julgamentos, intenções e caráter — daquilo que foge ao nosso "
            "domínio, como clima, opiniões alheias e imprevistos.\n\n"
            "## Virtude como Bem Supremo\n\n"
            "Os estoicos resumem a vida ética em quatro virtudes práticas: **sabedoria**, **coragem**, "
            "**justiça** e **temperança**. Bens materiais são tratados como preferíveis quando presentes, "
            "mas nunca indispensáveis para agir com retidão.\n\n"
            "## Diário de Reflexão Noturna\n\n"
            "Registrar ao fim do dia onde agimos por impulso e como responderíamos com mais calma amanhã "
            "transforma a filosofia em hábito cotidiano."
        ),
    ),
    _DemoBookSeed(
        shelf_index=2,
        position_on_shelf=1,
        title="Método Científico e Estatística",
        spine_color="#4c2c4a",
        spine_style="cloth",
        content_md=(
            "# Pensamento Empírico e Evidência\n\n"
            "O método científico avança formulando hipóteses testáveis e buscando tentativas honestas de "
            "refutação. Correlação observada em uma amostra não implica automaticamente causalidade sem "
            "controle adequado de variáveis de confusão.\n\n"
            "## Amostragem, Viés e Variabilidade\n\n"
            "Médias isoladas podem enganar quando distribuições são assimétricas; observar mediana, "
            "dispersão e intervalos de confiança evita conclusões precipitadas a partir de poucos casos.\n\n"
            "## Reprodutibilidade\n\n"
            "Descrever critérios de coleta, tamanho amostral e limitações permite que outros pesquisadores "
            "verifiquem resultados de maneira independente."
        ),
    ),
    _DemoBookSeed(
        shelf_index=3,
        position_on_shelf=0,
        title="Diário de Receitas e Fermentação",
        spine_color="#384047",
        spine_style="modern",
        content_md=(
            "# Pão Artesanal e Fermentação Natural\n\n"
            "Farinha, água, sal e fermento natural bastam para criar um ecossistema vivo de leveduras "
            "selvagens e bactérias lácticas. O equilíbrio entre temperatura ambiente e tempo de descanso "
            "define acidez, aroma e abertura do miolo.\n\n"
            "## Hidratação e Dobras\n\n"
            "Massas com 72% de hidratação ganham estrutura sem sova exaustiva através de séries leves de "
            "dobras a cada trinta minutos, desenvolvendo a rede de glúten com delicadeza.\n\n"
            "## Notas de Forno\n\n"
            "Pré-aquecer a panela de ferro a 250 graus garante vapor retido nos primeiros vinte minutos de "
            "cocção, resultando em crosta dourada e crocante."
        ),
    ),
)


async def _ensure_demo_sandbox_user(db: AsyncSession) -> User:
    """Fetch or create the internal visitor demo sandbox account idempotently."""
    result = await db.execute(select(User).where(User.email == DEMO_SANDBOX_EMAIL))
    user = result.scalar_one_or_none()
    if user is None:
        password_hash = await asyncio.to_thread(
            hash_password, f"sandbox-{os.urandom(16).hex()}"
        )
        user = User(
            email=DEMO_SANDBOX_EMAIL,
            password_hash=password_hash,
            name=DEMO_SANDBOX_NAME,
            plan_tier="free",
        )
        db.add(user)
        await db.flush()
    elif user.plan_tier != "free":
        user.plan_tier = "free"
        await db.flush()
    return user


async def _ensure_admin_user(db: AsyncSession) -> User | None:
    """Fetch or create the separate admin/evaluator Premium account when configured."""
    if not ADMIN_PASSWORD:
        return None
    result = await db.execute(select(User).where(User.email == ADMIN_EMAIL))
    user = result.scalar_one_or_none()
    if user is None:
        password_hash = await asyncio.to_thread(hash_password, ADMIN_PASSWORD)
        user = User(
            email=ADMIN_EMAIL,
            password_hash=password_hash,
            name=ADMIN_NAME,
            plan_tier="premium",
        )
        db.add(user)
        await db.flush()
    elif user.plan_tier != "premium":
        user.plan_tier = "premium"
        await db.flush()

    lib_res = await db.execute(
        select(Library).where(Library.user_id == user.id).order_by(Library.created_at)
    )
    if lib_res.scalars().first() is None:
        admin_lib = Library(
            user_id=user.id,
            name="Biblioteca do Administrador",
            room_theme=DEMO_ROOM_THEME,
            lighting_preset=DEMO_LIGHTING_PRESET,
            visibility="private",
        )
        db.add(admin_lib)
        await db.flush()
        bookcase = RoomItem(
            library_id=admin_lib.id,
            slot_key="wall_left_1",
            item_type="bookcase",
            style_variant="classic_walnut",
            finish_variant="walnut",
        )
        db.add(bookcase)
        await db.flush()
        for idx, shelf_name in enumerate(_DEMO_SHELVES[:3]):
            db.add(
                Shelf(
                    library_id=admin_lib.id,
                    room_item_id=bookcase.id,
                    name=shelf_name,
                    position_index=idx,
                )
            )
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
    """Idempotently seed the public demo sandbox library and separate admin account."""
    await _ensure_admin_user(db)
    user = await _ensure_demo_sandbox_user(db)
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
