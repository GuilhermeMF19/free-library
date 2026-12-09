from copy import deepcopy
from typing import Any

ROOM_THEMES: dict[str, dict[str, Any]] = {
    "nogueira_classica": {
        "key": "nogueira_classica",
        "name": "Nogueira Clássica",
        "description": "Madeira nogueira quente, estuque creme e latão envelhecido.",
        "plan_tier": "free",
        "default_lighting": "warm",
        "palette": {
            "wall": "#efe7da",
            "floor": "#6d4c37",
            "trim": "#3d281c",
            "accent": "#b8944f",
        },
    },
    "estudio_carvalho": {
        "key": "estudio_carvalho",
        "name": "Estúdio Carvalho & Preto Fosco",
        "description": "Carvalho natural, paredes grafite suave e detalhes em aço fosco.",
        "plan_tier": "premium",
        "default_lighting": "daylight",
        "palette": {
            "wall": "#d7d4ce",
            "floor": "#9c7a54",
            "trim": "#232528",
            "accent": "#40444b",
        },
    },
    "biblioteca_noturna": {
        "key": "biblioteca_noturna",
        "name": "Biblioteca Noturna Âmbar",
        "description": "Painéis escuros, madeira ébano e iluminação âmbar acolhedora.",
        "plan_tier": "premium",
        "default_lighting": "amber",
        "palette": {
            "wall": "#2c2927",
            "floor": "#3a2a21",
            "trim": "#1a1715",
            "accent": "#d9943a",
        },
    },
}

LIGHTING_PRESETS: dict[str, dict[str, str]] = {
    "warm": {"key": "warm", "name": "Luz Quente"},
    "warm_lamp": {"key": "warm_lamp", "name": "Abajur Aconchegante"},
    "daylight": {"key": "daylight", "name": "Luz Natural"},
    "amber": {"key": "amber", "name": "Âmbar Noturno"},
}

ROOM_SLOTS: dict[str, dict[str, Any]] = {
    "wall_left_1": {
        "key": "wall_left_1",
        "name": "Parede Esquerda Principal",
        "category": "wall",
        "allowed_item_types": ["bookcase"],
    },
    "wall_left_2": {
        "key": "wall_left_2",
        "name": "Parede Esquerda Secundária",
        "category": "wall",
        "allowed_item_types": ["bookcase"],
    },
    "wall_right_1": {
        "key": "wall_right_1",
        "name": "Parede Direita Principal",
        "category": "wall",
        "allowed_item_types": ["bookcase", "desk"],
    },
    "wall_right_2": {
        "key": "wall_right_2",
        "name": "Parede Direita Secundária",
        "category": "wall",
        "allowed_item_types": ["bookcase", "desk", "wall_art"],
    },
    "corner_left": {
        "key": "corner_left",
        "name": "Canto Esquerdo",
        "category": "floor",
        "allowed_item_types": ["floor_lamp", "plant"],
    },
    "center_floor": {
        "key": "center_floor",
        "name": "Centro do Piso",
        "category": "floor",
        "allowed_item_types": ["rug"],
    },
    "seating": {
        "key": "seating",
        "name": "Área de Leitura",
        "category": "floor",
        "allowed_item_types": ["armchair"],
    },
}

ITEM_CATALOG: dict[str, dict[str, Any]] = {
    "bookcase": {
        "key": "bookcase",
        "name": "Estante de Livros",
        "category": "bookcase",
        "shelves_per_unit": 4,
        "styles": [
            {"key": "classic_walnut", "name": "Clássica com Moldura"},
            {"key": "minimal_oak", "name": "Minimalista Ripada"},
            {"key": "amber_library", "name": "Biblioteca Alta"},
        ],
        "finishes": [
            {"key": "walnut", "name": "Nogueira"},
            {"key": "oak", "name": "Carvalho"},
            {"key": "amber_wood", "name": "Âmbar"},
            {"key": "ebony", "name": "Ébano"},
        ],
    },
    "desk": {
        "key": "desk",
        "name": "Escrivaninha",
        "category": "furniture",
        "styles": [
            {"key": "classic_desk", "name": "Clássica"},
            {"key": "studio_desk", "name": "Estúdio"},
        ],
        "finishes": [
            {"key": "walnut", "name": "Nogueira"},
            {"key": "oak", "name": "Carvalho"},
            {"key": "matte_black", "name": "Preto Fosco"},
        ],
    },
    "wall_art": {
        "key": "wall_art",
        "name": "Quadro Decorativo",
        "category": "furniture",
        "styles": [
            {"key": "botanical_frame", "name": "Gravura Botânica"},
            {"key": "architectural_print", "name": "Esboço Arquitetônico"},
        ],
        "finishes": [
            {"key": "brass", "name": "Latão"},
            {"key": "walnut", "name": "Nogueira"},
            {"key": "matte_black", "name": "Preto Fosco"},
        ],
    },
    "floor_lamp": {
        "key": "floor_lamp",
        "name": "Luminária de Chão",
        "category": "furniture",
        "styles": [
            {"key": "brass_arch", "name": "Arco em Latão"},
            {"key": "tripod_linen", "name": "Tripé com Cúpula"},
        ],
        "finishes": [
            {"key": "brass", "name": "Latão"},
            {"key": "matte_black", "name": "Preto Fosco"},
            {"key": "bronze", "name": "Bronze"},
        ],
    },
    "plant": {
        "key": "plant",
        "name": "Planta Ornamental",
        "category": "furniture",
        "styles": [
            {"key": "fiddle_leaf", "name": "Ficus Lyrata"},
            {"key": "monstera_pot", "name": "Costela-de-Adão"},
        ],
        "finishes": [
            {"key": "terracotta", "name": "Terracota"},
            {"key": "ceramic_cream", "name": "Cerâmica Creme"},
            {"key": "dark_stone", "name": "Pedra Escura"},
        ],
    },
    "rug": {
        "key": "rug",
        "name": "Tapete",
        "category": "furniture",
        "styles": [
            {"key": "persian_woven", "name": "Persa Clássico"},
            {"key": "herringbone_wool", "name": "Lã Espinha de Peixe"},
        ],
        "finishes": [
            {"key": "burgundy", "name": "Bordô"},
            {"key": "oatmeal", "name": "Aveia"},
            {"key": "charcoal", "name": "Grafite"},
        ],
    },
    "armchair": {
        "key": "armchair",
        "name": "Poltrona de Leitura",
        "category": "furniture",
        "styles": [
            {"key": "chesterfield", "name": "Chesterfield"},
            {"key": "lounge_nordic", "name": "Poltrona Nórdica"},
        ],
        "finishes": [
            {"key": "cognac_leather", "name": "Couro Conhaque"},
            {"key": "olive_velvet", "name": "Veludo Oliva"},
            {"key": "charcoal_linen", "name": "Linho Grafite"},
        ],
    },
}


def get_catalog_payload() -> dict[str, Any]:
    """Return the curated room themes, slots, furniture items, and lighting presets."""
    return {
        "themes": deepcopy(ROOM_THEMES),
        "slots": deepcopy(ROOM_SLOTS),
        "items": deepcopy(ITEM_CATALOG),
        "lighting_presets": deepcopy(LIGHTING_PRESETS),
    }


def is_valid_variant(item_type: str, style_variant: str, finish_variant: str) -> bool:
    """Verify that item_type, style_variant, and finish_variant exist in ITEM_CATALOG."""
    item_def = ITEM_CATALOG.get(item_type)
    if item_def is None:
        return False
    valid_styles = {entry["key"] for entry in item_def["styles"]}
    valid_finishes = {entry["key"] for entry in item_def["finishes"]}
    return style_variant in valid_styles and finish_variant in valid_finishes
