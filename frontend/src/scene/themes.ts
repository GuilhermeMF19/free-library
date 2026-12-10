export type RoomThemeKey =
  | 'nogueira_classica'
  | 'estudio_carvalho'
  | 'biblioteca_noturna'
  | 'jardim_botanico'
  | 'atelier_minimalista';

export type LightingPresetKey = 'warm' | 'warm_lamp' | 'daylight' | 'amber';

export interface ThemeConfig {
  key: RoomThemeKey;
  wallColor: string;
  floorColor: string;
  floorGrainColor: string;
  trimColor: string;
  accentColor: string;
  wainscotColor: string;
  cutawayEdgeColor: string;
  wallRoughness: number;
  floorRoughness: number;
  accentMetalness: number;
  accentRoughness: number;
  defaultLighting: LightingPresetKey;
}

export interface LightingConfig {
  key: LightingPresetKey;
  ambientColor: string;
  ambientIntensity: number;
  keyLightColor: string;
  keyLightIntensity: number;
  fillLightColor: string;
  fillLightIntensity: number;
  lampColor: string;
  lampIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
}

export const THEME_CONFIGS: Record<RoomThemeKey, ThemeConfig> = {
  nogueira_classica: {
    key: 'nogueira_classica',
    wallColor: '#efe7da',
    floorColor: '#6d4c37',
    floorGrainColor: '#472f1f',
    trimColor: '#3d281c',
    accentColor: '#b8944f',
    wainscotColor: '#4e3324',
    cutawayEdgeColor: '#1b1613',
    wallRoughness: 0.88,
    floorRoughness: 0.52,
    accentMetalness: 0.86,
    accentRoughness: 0.28,
    defaultLighting: 'warm',
  },
  estudio_carvalho: {
    key: 'estudio_carvalho',
    wallColor: '#d7d4ce',
    floorColor: '#9c7a54',
    floorGrainColor: '#785a39',
    trimColor: '#232528',
    accentColor: '#40444b',
    wainscotColor: '#2c2f34',
    cutawayEdgeColor: '#17191c',
    wallRoughness: 0.84,
    floorRoughness: 0.56,
    accentMetalness: 0.72,
    accentRoughness: 0.42,
    defaultLighting: 'daylight',
  },
  biblioteca_noturna: {
    key: 'biblioteca_noturna',
    wallColor: '#2c2927',
    floorColor: '#3a2a21',
    floorGrainColor: '#211711',
    trimColor: '#1a1715',
    accentColor: '#d9943a',
    wainscotColor: '#211c19',
    cutawayEdgeColor: '#110f0e',
    wallRoughness: 0.82,
    floorRoughness: 0.46,
    accentMetalness: 0.88,
    accentRoughness: 0.26,
    defaultLighting: 'amber',
  },
  jardim_botanico: {
    key: 'jardim_botanico',
    wallColor: '#cfd8cd',
    floorColor: '#9a7a56',
    floorGrainColor: '#755939',
    trimColor: '#4b5d4e',
    accentColor: '#b59652',
    wainscotColor: '#5e7361',
    cutawayEdgeColor: '#252e27',
    wallRoughness: 0.86,
    floorRoughness: 0.54,
    accentMetalness: 0.78,
    accentRoughness: 0.34,
    defaultLighting: 'daylight',
  },
  atelier_minimalista: {
    key: 'atelier_minimalista',
    wallColor: '#eae7e1',
    floorColor: '#b18963',
    floorGrainColor: '#8b6645',
    trimColor: '#33363b',
    accentColor: '#585d66',
    wainscotColor: '#dcd7ce',
    cutawayEdgeColor: '#1f2124',
    wallRoughness: 0.84,
    floorRoughness: 0.5,
    accentMetalness: 0.65,
    accentRoughness: 0.38,
    defaultLighting: 'daylight',
  },
};

export const LIGHTING_CONFIGS: Record<LightingPresetKey, LightingConfig> = {
  warm: {
    key: 'warm',
    ambientColor: '#fff1db',
    ambientIntensity: 0.38,
    keyLightColor: '#ffe7c4',
    keyLightIntensity: 2.1,
    fillLightColor: '#b8cbe8',
    fillLightIntensity: 0.65,
    lampColor: '#ffbf69',
    lampIntensity: 2.6,
    hemiSky: '#f7ebd9',
    hemiGround: '#3d2c20',
    hemiIntensity: 0.48,
  },
  warm_lamp: {
    key: 'warm_lamp',
    ambientColor: '#ffe5c2',
    ambientIntensity: 0.28,
    keyLightColor: '#ffd4a3',
    keyLightIntensity: 1.45,
    fillLightColor: '#96aecf',
    fillLightIntensity: 0.45,
    lampColor: '#ffaa47',
    lampIntensity: 4.2,
    hemiSky: '#ebd4b7',
    hemiGround: '#2b1e16',
    hemiIntensity: 0.36,
  },
  daylight: {
    key: 'daylight',
    ambientColor: '#f2f6fc',
    ambientIntensity: 0.48,
    keyLightColor: '#fffaf2',
    keyLightIntensity: 2.45,
    fillLightColor: '#c7dcf5',
    fillLightIntensity: 0.85,
    lampColor: '#ffe4b5',
    lampIntensity: 1.4,
    hemiSky: '#eef4ff',
    hemiGround: '#4a4035',
    hemiIntensity: 0.56,
  },
  amber: {
    key: 'amber',
    ambientColor: '#ffd8a8',
    ambientIntensity: 0.22,
    keyLightColor: '#ffc078',
    keyLightIntensity: 1.15,
    fillLightColor: '#7288ab',
    fillLightIntensity: 0.35,
    lampColor: '#ff9e3b',
    lampIntensity: 4.8,
    hemiSky: '#b58e65',
    hemiGround: '#1a1410',
    hemiIntensity: 0.28,
  },
};

export function getThemeConfig(themeKey: string | undefined | null): ThemeConfig {
  if (themeKey && themeKey in THEME_CONFIGS) {
    return THEME_CONFIGS[themeKey as RoomThemeKey];
  }
  return THEME_CONFIGS.nogueira_classica;
}

export function getLightingConfig(
  lightingKey: string | undefined | null,
  fallbackTheme?: ThemeConfig,
): LightingConfig {
  if (lightingKey && lightingKey in LIGHTING_CONFIGS) {
    return LIGHTING_CONFIGS[lightingKey as LightingPresetKey];
  }
  if (fallbackTheme) {
    return LIGHTING_CONFIGS[fallbackTheme.defaultLighting];
  }
  return LIGHTING_CONFIGS.warm;
}
