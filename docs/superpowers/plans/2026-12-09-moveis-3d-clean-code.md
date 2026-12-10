# Bloco 4: Expansão de Móveis 3D, Customização Avançada e Clean Code — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refatorar `FurnitureModels.tsx` em módulos 3D isolados com `FURNITURE_REGISTRY`, adicionar 5 novos móveis 3D procedurais, 2 novos slots curados sem colisão e 2 novos temas Premium validados no backend.

**Architecture:** O frontend extrai cada móvel existente para seu próprio arquivo em `frontend/src/scene/furniture/` preservando 100% da aparência atual, introduz um registro declarativo (`registry.ts`) e adiciona os 5 novos móveis + 2 slots + 2 temas. O backend atualiza `catalog.py`, `plans.py` e `library/usecases.py` para suportar os novos slots, itens, temas e a verificação de `plan_tier` por item.

**Tech Stack:** React 18, TypeScript, Three.js, `@react-three/fiber`, Tailwind CSS, Vitest + Testing Library, Python 3.12, FastAPI, Pytest.

**Spec:** [2026-12-09-moveis-3d-clean-code-design.md](file:///home/guilherme/Documentos/projetos/library/docs/superpowers/specs/2026-12-09-moveis-3d-clean-code-design.md)

## Global Constraints

- Cada item 3D deve viver em seu próprio arquivo em `frontend/src/scene/furniture/<Nome>Model.tsx` sem lógica de roteamento `if/switch` gigante em `FurnitureModels.tsx`.
- Nenhum asset binário `.glb`/`.gltf` externo deve ser adicionado; todos os móveis são procedurais usando materiais PBR memoizados de `materials.ts`.
- Todos os slots em `SLOT_TRANSFORMS` devem passar pelo teste automático de ausência de colisão de *footprints* e limites dentro de `ROOM_BOUNDS`.
- Itens e temas marcados com `plan_tier: "premium"` devem ser bloqueados no backend com HTTP `403` (`PLAN_LIMIT_REACHED`) para contas Free.

## Review Focus

- `BOOKCASE_SHELF_Y` continua exportado e com os mesmos valores `[0.36, 0.94, 1.52, 2.1]` para não deslocar livros 3D nas prateleiras.
- `TrophyPedestalModel` deve renderizar com segurança (fallback para Elo `iron`) quando `user` for `null` (ex.: modo `demo` ou `shared_readonly`).
- Um `item_type` desconhecido vindo da API não deve quebrar a cena 3D (retornar `null` silenciosamente via `FURNITURE_REGISTRY`).
- Os 2 novos slots (`corner_right`, `side_table`) não podem colidir com `wall_right_2`, `seating` nem `center_floor`, e seus presets de câmera devem respeitar `clampCameraZoom`.
- Usuário Free tentando colocar `globe_stand` ou tema `jardim_botanico` via API direta recebe HTTP `403` com `code: "PLAN_LIMIT_REACHED"`.

---

### Task 1: Backend — Novos slots, itens, temas Premium e validação de `plan_tier` por item

**Files:**
- Modify: `backend/app/modules/library/catalog.py`
- Modify: `backend/app/plans.py`
- Modify: `backend/app/modules/library/usecases.py`
- Test: `backend/tests/test_library_customization.py`

**Interfaces:**
- Produces:
  - Novos slots em `ROOM_SLOTS`: `corner_right`, `side_table`.
  - Novos itens em `ITEM_CATALOG`: `coffee_table`, `globe_stand`, `wall_clock`, `study_board`, `trophy_pedestal` (todos com `"plan_tier": "premium"`).
  - Novos temas em `ROOM_THEMES` e `PLAN_LIMITS["premium"].allowed_themes`: `jardim_botanico`, `atelier_minimalista`.
  - Validação em `upsert_room_slot` rejeitando item com `plan_tier == "premium"` para usuário `free` com `PlanLimitExceededError`.

- [ ] **Step 1: Escrever testes falhando em `backend/tests/test_library_customization.py`**

Adicionar testes validando:
- `test_catalog_exposes_new_slots_items_and_premium_themes`
- `test_free_user_cannot_place_premium_furniture_item_or_new_premium_theme`: `PUT /api/library/slots/corner_right` com `item_type="globe_stand"` e `PATCH /api/library/theme` com `room_theme="jardim_botanico"` retornam `403` (`PLAN_LIMIT_REACHED`) para Free.
- `test_premium_user_can_place_new_items_in_new_slots_and_switch_to_new_themes`: ambos retornam `200` para Premium.

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `backend/.venv/bin/pytest backend/tests/test_library_customization.py -v`
Expected: FAIL.

- [ ] **Step 3: Atualizar `catalog.py`, `plans.py` e `library/usecases.py`**

Registrar os 2 novos slots (`corner_right`, `side_table`), os 5 novos itens com estilos/acabamentos e `"plan_tier": "premium"` (mantendo `"plan_tier": "free"` nos itens básicos), e os 2 novos temas em `ROOM_THEMES` + `PLAN_LIMITS["premium"]` (`max_themes=5`). Em `upsert_room_slot`, verificar `item_spec.get("plan_tier") == "premium" and user.plan_tier != "premium"` levantando `PlanLimitExceededError`.

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `backend/.venv/bin/pytest backend/tests/test_library_customization.py -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/modules/library/catalog.py backend/app/plans.py backend/app/modules/library/usecases.py backend/tests/test_library_customization.py
git commit -m "feat(catalog): add new 3D furniture items, slots, premium themes and item tier checks"
```

---

### Task 2: Frontend — Refatoração Clean Code de `FurnitureModels.tsx` em `scene/furniture/`

**Files:**
- Create: `frontend/src/scene/furniture/types.ts`
- Create: `frontend/src/scene/furniture/BookcaseModel.tsx`
- Create: `frontend/src/scene/furniture/DeskModel.tsx`
- Create: `frontend/src/scene/furniture/WallArtModel.tsx`
- Create: `frontend/src/scene/furniture/FloorLampModel.tsx`
- Create: `frontend/src/scene/furniture/PlantModel.tsx`
- Create: `frontend/src/scene/furniture/RugModel.tsx`
- Create: `frontend/src/scene/furniture/ArmchairModel.tsx`
- Create: `frontend/src/scene/furniture/registry.ts`
- Modify: `frontend/src/scene/FurnitureModels.tsx` (reduzir a orquestrador fino + re-export de `BOOKCASE_SHELF_Y`)
- Test: `frontend/src/__tests__/furnitureRegistry.test.ts`

**Interfaces:**
- Produces:
  - `FurnitureItemProps` (`item`, `lighting`, `onFocusSlot`, `userElo?`, `children?`)
  - `FURNITURE_REGISTRY: Record<string, ComponentType<FurnitureItemProps>>`
  - Re-export compatível de `BOOKCASE_SHELF_Y` e `FurnitureModels` em `frontend/src/scene/FurnitureModels.tsx`.

- [ ] **Step 1: Escrever teste falhando para `FURNITURE_REGISTRY` e compatibilidade de `BOOKCASE_SHELF_Y`**

Criar `frontend/src/__tests__/furnitureRegistry.test.ts` verificando que os 7 tipos existentes (`bookcase`, `desk`, `wall_art`, `floor_lamp`, `plant`, `rug`, `armchair`) estão registrados em `FURNITURE_REGISTRY`, que tipos desconhecidos retornam `undefined` sem lançar erro, e que `BOOKCASE_SHELF_Y` mantém `[0.36, 0.94, 1.52, 2.1]`.

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `cd frontend && npm test -- --run src/__tests__/furnitureRegistry.test.ts`
Expected: FAIL (`Cannot find module '../scene/furniture/registry'`).

- [ ] **Step 3: Extrair os 7 modelos para `frontend/src/scene/furniture/` e simplificar `FurnitureModels.tsx`**

Mover cada modelo sem alterar sua geometria nem materiais, criar `types.ts` e `registry.ts`, e reescrever `FurnitureModels.tsx` para buscar `const Renderer = FURNITURE_REGISTRY[item.item_type]` e renderizar dentro do `<group position={...} rotation={...}>`.

- [ ] **Step 4: Rodar os testes do frontend para confirmar zero regressão**

Run: `cd frontend && npm test -- --run`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/scene/furniture frontend/src/scene/FurnitureModels.tsx frontend/src/__tests__/furnitureRegistry.test.ts
git commit -m "refactor(3d): split FurnitureModels into modular per-item components with registry"
```

---

### Task 3: Frontend — 5 novos móveis 3D, 2 novos slots sem colisão, 2 novos temas e `CustomizationDrawer`

**Files:**
- Create: `frontend/src/scene/furniture/CoffeeTableModel.tsx`
- Create: `frontend/src/scene/furniture/GlobeStandModel.tsx`
- Create: `frontend/src/scene/furniture/WallClockModel.tsx`
- Create: `frontend/src/scene/furniture/StudyBoardModel.tsx`
- Create: `frontend/src/scene/furniture/TrophyPedestalModel.tsx`
- Modify: `frontend/src/scene/furniture/registry.ts`
- Modify: `frontend/src/scene/slotLayout.ts` (adicionar `corner_right`, `side_table` e seus `CAMERA_PRESETS`)
- Modify: `frontend/src/scene/themes.ts` (adicionar `jardim_botanico` e `atelier_minimalista`)
- Modify: `frontend/src/scene/LibraryCanvas.tsx` (passar `userElo` para `FurnitureModels`)
- Modify: `frontend/src/components/CustomizationDrawer.tsx` (exibir badge Premium nos itens/temas bloqueados)
- Test: `frontend/src/__tests__/sceneLayout.test.ts` e `frontend/src/__tests__/furnitureRegistry.test.ts`

**Interfaces:**
- Consumes: `SLOT_TRANSFORMS`, `ROOM_THEMES` do backend, `user?.elo` da store, `FURNITURE_REGISTRY`.
- Produces: 5 novos renderizadores 3D registrados, 2 novos slots e presets de câmera, 2 novos temas visuais.

- [ ] **Step 1: Atualizar testes falhando em `furnitureRegistry.test.ts` e `sceneLayout.test.ts`**

Validar:
- Todos os 12 `item_type` (7 existentes + `coffee_table`, `globe_stand`, `wall_clock`, `study_board`, `trophy_pedestal`) estão registrados em `FURNITURE_REGISTRY`.
- `SLOT_TRANSFORMS` inclui `corner_right` e `side_table`, todos dentro de `ROOM_BOUNDS` e **sem interseção de bounding boxes (AABB)** entre quaisquer dois slots de piso/parede.
- `CAMERA_PRESETS` de `corner_right` e `side_table` respeitam `clampCameraZoom`.
- `getRoomTheme('jardim_botanico')` e `getRoomTheme('atelier_minimalista')` retornam paletas distintas do fallback padrão.

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `cd frontend && npm test -- --run src/__tests__/furnitureRegistry.test.ts src/__tests__/sceneLayout.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar os 5 novos modelos 3D, atualizar `slotLayout.ts`, `themes.ts`, `registry.ts` e `CustomizationDrawer.tsx`**

Criar cada um dos 5 arquivos em `frontend/src/scene/furniture/` com materiais PBR memoizados (com `TrophyPedestalModel` variando cor/emissive do troféu de acordo com `userElo`, default `iron`). Registrar em `registry.ts`, adicionar `corner_right` e `side_table` em `slotLayout.ts`, adicionar os 2 novos temas em `themes.ts` e exibir indicador Premium no `CustomizationDrawer.tsx`.

- [ ] **Step 4: Rodar testes e build final do frontend**

Run: `cd frontend && npm test -- --run && npm run build`
Expected: PASS e build limpo sem erros de TypeScript.

- [ ] **Step 5: Commit**

```bash
git add frontend/src
git commit -m "feat(3d): add 5 modular furniture models, 2 room slots and 2 premium themes"
```
