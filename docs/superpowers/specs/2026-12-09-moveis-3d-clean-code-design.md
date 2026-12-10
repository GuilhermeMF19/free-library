# Design: Bloco 4 — Expansão de Móveis 3D, Customização Avançada e Clean Code

**Data:** 2026-12-09
**Escopo:** Frontend (`scene/furniture/*`, `scene/slotLayout.ts`, `scene/themes.ts`, `scene/materials.ts`, `CustomizationDrawer`) e Backend (`modules/library/catalog.py`, `plans.py`, `modules/library/usecases.py`)

## 1. Intenção e Porquê

Hoje todos os 7 móveis 3D da biblioteca (`BookcaseModel`, `DeskModel`, `WallArtModel`, `FloorLampModel`, `PlantModel`, `RugModel`, `ArmchairModel`) vivem em um único arquivo de 640 linhas (`FurnitureModels.tsx`). Adicionar novos móveis, estilos e temas diretamente nesse arquivo degradaria a manutenção e dificultaria evoluções futuras.

O objetivo do Bloco 4 é refatorar a camada 3D aplicando **Clean Code** (um arquivo focado por móvel + registro declarativo aberto para extensão) e expandir o catálogo com novos móveis, slots sem colisão e temas extras — incluindo um item especial (**Pedestal de Conquistas**) que reflete o **Elo** do usuário na cena 3D e diferencia claramente o plano Free do Premium.

## 2. Objetivos, Não-Objetivos e Anti-Objetivos

- **Objetivos:**
  - Quebrar `FurnitureModels.tsx` em módulos independentes em `frontend/src/scene/furniture/` (1 arquivo por item 3D) conectados por um `FURNITURE_REGISTRY` declarativo.
  - Adicionar 5 novos itens 3D procedurais leves (sem baixar arquivos `.glb` pesados):
    1. `coffee_table` — Mesa lateral / de centro com livros empilhados e xícara.
    2. `globe_stand` — Globo terrestre decorativo em pedestal.
    3. `wall_clock` — Relógio de parede (clássico latão ou minimalista).
    4. `study_board` — Quadro de notas/estudo de parede com cartões fixados.
    5. `trophy_pedestal` — Pedestal de Troféu cujo acabamento metálico/cristal reflete o **Elo** atual do usuário (Bloco 2).
  - Adicionar 2 novos slots curados no diorama (`corner_right` e `side_table`) com presets de câmera dedicados e testes automáticos garantindo zero colisão de *footprints* e câmera sempre externa.
  - Adicionar 2 novos temas exclusivos Premium (`jardim_botanico` e `atelier_minimalista`) e flag `plan_tier: "free" | "premium"` por item/estilo no catálogo, reforçada no backend.
- **Não-objetivos:**
  - Não introduzir posicionamento livre por arraste (drag-and-drop 3D arbitrário) nesta fase — slots curados garantem estética realista e zero sobreposição no mobile e desktop.
  - Não adicionar modelos `.glb`/`.gltf` externos pesados que degradem o carregamento PWA/mobile.
- **Anti-objetivos:**
  - Nunca criar geometrias/texturas sem memoização (`useMemo`) dentro do loop de renderização do React Three Fiber.
  - Nunca permitir que um novo slot ou móvel colida com `ROOM_BOUNDS` ou com footprints de slots vizinhos.

## 3. Abordagens Consideradas

1. **Módulos procedurais isolados por item (`scene/furniture/*.tsx`) + `FURNITURE_REGISTRY` *(Escolhida)***
   - *Como funciona:* Cada móvel 3D é um componente puro em seu próprio arquivo que consome `FurnitureItemProps` e reutiliza materiais PBR de `materials.ts`. `FurnitureModels.tsx` vira um orquestrador enxuto (~40 linhas) que consulta `FURNITURE_REGISTRY[item.item_type]`.
   - *Prós:* Clean Code real (Single Responsibility + Open/Closed), bundle leve, carregamento instantâneo sem assets binários extras, fácil de testar e manter.
   - *Contras:* Exige cuidado com proporções manuais das primitivas Three.js (mitigado pelos testes de layout/footprint).
2. **Importação de modelos `.glb` externos via `useGLTF`**
   - *Descartada:* Aumenta peso de download, exige pipeline de compressão Draco/KTX2 e quebra consistência visual com os materiais procedurais já existentes na sala.

## 4. Decisões de Produto e Arquitetura

### 4.1. Estrutura Modular em `frontend/src/scene/furniture/`
```text
frontend/src/scene/furniture/
├── types.ts                # FurnitureItemProps, FurnitureRenderer
├── BookcaseModel.tsx       # exporta BOOKCASE_SHELF_Y + BookcaseModel
├── DeskModel.tsx
├── WallArtModel.tsx
├── FloorLampModel.tsx
├── PlantModel.tsx
├── RugModel.tsx
├── ArmchairModel.tsx
├── CoffeeTableModel.tsx    # Novo
├── GlobeStandModel.tsx     # Novo
├── WallClockModel.tsx      # Novo
├── StudyBoardModel.tsx     # Novo
├── TrophyPedestalModel.tsx # Novo (lê elo do usuário para cor/brilho do troféu)
└── registry.ts             # FURNITURE_REGISTRY: Record<string, FurnitureRenderer>
```

### 4.2. Novos Slots, Temas e Regras Free vs Premium
- **Novos slots (`slotLayout.ts` + `backend/app/modules/library/catalog.py`):**
  - `corner_right`: canto frontal-direito (`position: [2.75, 0, -2.55]`, `footprint: [0.75, 0.75]`), aceita `globe_stand`, `trophy_pedestal`, `plant`, `floor_lamp`.
  - `side_table`: ao lado da poltrona (`position: [1.05, 0, 2.35]`, `footprint: [0.70, 0.70]`), aceita `coffee_table`.
  - Slots existentes `wall_right_2` e `wall_right_1` também passam a aceitar `wall_clock` e `study_board` (quando aplicável).
- **Novos temas Premium (`themes.ts` + `catalog.py` + `plans.py`):**
  - `jardim_botanico`: paredes verde-sálvia suave, carvalho claro, detalhes em latão fosco e iluminação natural.
  - `atelier_minimalista`: estuque pedra claro, madeira freijó, detalhes grafite e iluminação daylight limpa.
- **Diferenciação Free vs Premium no Catálogo:**
  - Itens básicos (`bookcase`, `desk`, `floor_lamp`, `plant`, `rug`, `armchair`, `wall_art`) continuam disponíveis no Free (respeitando teto de 2 móveis decorativos e 1 estante).
  - Itens novos especiais (`coffee_table`, `globe_stand`, `wall_clock`, `study_board`, `trophy_pedestal`) e temas extras (`estudio_carvalho`, `biblioteca_noturna`, `jardim_botanico`, `atelier_minimalista`) marcados com `plan_tier: "premium"`, validados no backend (`upsert_room_slot`) retornando `PLAN_LIMIT_REACHED` (HTTP 403) se usuário Free tentar salvar, e exibidos com cadeado/badge Premium no `CustomizationDrawer`.

## 5. O que Fica a Cargo do Implementador

- Detalhes geométricos exatos dos 5 novos móveis procedurais respeitando rigorosamente o `footprint` de cada slot.
- Paleta exata dos acabamentos dos 2 novos temas em `frontend/src/scene/themes.ts` e `backend/app/modules/library/catalog.py`.
- Reorganização do `CustomizationDrawer` por abas/seções ("Temas", "Estantes", "Móveis & Decoração") caso a lista fique extensa no mobile.
