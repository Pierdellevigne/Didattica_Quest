import * as xb from 'xrblocks';
import {
  BACKGROUND_CARD_POS,
  BACKGROUND_CARD_ROT_Y,
  BACKGROUND_PRESETS,
  DEFAULT_BACKGROUND_CONFIG,
  UI_COLORS,
} from '../constants.ts';
import type { BackgroundConfig, BackgroundMode } from '../types.ts';

export interface BackgroundCardCallbacks {
  onChangeMode: (mode: BackgroundMode) => void;
  onChangeColor: (colorHex: string, forceSolid?: boolean) => void;
  onClose: () => void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function normalizeHex(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((ch) => ch + ch)
      .join('');
    return `#${expanded.toUpperCase()}`;
  }
  return null;
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const normalized = normalizeHex(hex) ?? '#0F172A';
  const r = Number.parseInt(normalized.slice(1, 3), 16) / 255;
  const g = Number.parseInt(normalized.slice(3, 5), 16) / 255;
  const b = Number.parseInt(normalized.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const l = (max + min) / 2;

  let h = 0;
  let s = 0;
  if (delta > 0.0001) {
    s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
    switch (max) {
      case r:
        h = (g - b) / delta + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / delta + 2;
        break;
      default:
        h = (r - g) / delta + 4;
        break;
    }
    h /= 6;
  }

  return {
    h: Math.round(h * 360) % 360,
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp(s, 0, 100) / 100;
  const light = clamp(l, 0, 100) / 100;

  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  const toHex = (channel: number): string =>
    Math.round(clamp((channel + m) * 255, 0, 255))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function createSectionLabel(text: string): xb.UIText {
  return new xb.UIText({
    text,
    style: {
      fontSize: 12,
      fontWeight: 'bold',
      color: UI_COLORS.textMuted,
    },
  });
}

export class BackgroundCard extends xb.UICard {
  private readonly modeButtons = new Map<BackgroundMode, xb.UIButton>();
  private readonly presetButtons = new Map<string, xb.UIButton>();
  private readonly previewSwatch: xb.UIPanel;
  private readonly hexInput: xb.UITextInput;
  private readonly hueValueText: xb.UIText;
  private readonly satValueText: xb.UIText;
  private readonly lightValueText: xb.UIText;
  private readonly hueSlider: xb.UISlider;
  private readonly satSlider: xb.UISlider;
  private readonly lightSlider: xb.UISlider;
  private readonly statusText: xb.UIText;

  private hue = 222;
  private sat = 47;
  private light = 11;
  private lastHex = DEFAULT_BACKGROUND_CONFIG.colorHex.toUpperCase();

  constructor(callbacks: BackgroundCardCallbacks) {
    const initialHsl = hexToHsl(DEFAULT_BACKGROUND_CONFIG.colorHex);

    const closeButton = new xb.UIButton({
      icon: 'close',
      ariaLabel: 'Chiudi pannello sfondo',
      style: {
        width: 32,
        height: 32,
        padding: 0,
        borderRadius: 16,
        justifyContent: 'center',
        alignItems: 'center',
        flexShrink: 0,
        backgroundColor: UI_COLORS.surfaceSubtle,
        borderColor: 'rgba(255, 255, 255, 0.18)',
        borderWidth: 1,
      },
      onClick: () => callbacks.onClose(),
    });

    const headerRow = new xb.UIPanel({
      style: {
        width: '100%',
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 8,
      },
      children: [
        new xb.UIPanel({
          style: { flexDirection: 'column', gap: 2, flexGrow: 1 },
          children: [
            new xb.UIText({
              text: 'Sfondo e Colore',
              style: {
                fontSize: 19,
                fontWeight: 'bold',
                color: UI_COLORS.textPrimary,
              },
            }),
            new xb.UIText({
              text: 'Scegli stanza trasparente o colore uniforme',
              style: { fontSize: 12, color: UI_COLORS.textSecondary },
            }),
          ],
        }),
        closeButton,
      ],
    });

    const modeButtons = new Map<BackgroundMode, xb.UIButton>();
    const modeDefs: Array<{ id: BackgroundMode; label: string; icon: string }> = [
      { id: 'passthrough', label: 'Stanza', icon: 'visibility' },
      { id: 'solid', label: 'Uniforme', icon: 'format_color_fill' },
    ];
    const modeRow = new xb.UIPanel({
      style: { width: '100%', flexDirection: 'row', gap: 8 },
      children: modeDefs.map(({ id, label, icon }) => {
        const btn = new xb.UIButton({
          label,
          icon,
          style: { flexGrow: 1, fontSize: 13 },
          onClick: () => callbacks.onChangeMode(id),
        });
        modeButtons.set(id, btn);
        return btn;
      }),
    });

    const presetButtons = new Map<string, xb.UIButton>();
    const makePresetButton = (preset: (typeof BACKGROUND_PRESETS)[number]) => {
      const swatch = new xb.UIPanel({
        pointerEvents: 'none',
        style: {
          width: 14,
          height: 14,
          borderRadius: 4,
          backgroundColor: preset.hex,
          borderColor: 'rgba(255, 255, 255, 0.45)',
          borderWidth: 1,
          flexShrink: 0,
        },
      });
      const label = new xb.UIText({
        text: preset.label,
        pointerEvents: 'none',
        style: {
          fontSize: 11,
          color: UI_COLORS.textSecondary,
        },
      });
      const btn = new xb.UIButton({
        ariaLabel: `Sfondo ${preset.label}`,
        style: {
          flexGrow: 1,
          width: '23%',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 5,
          paddingLeft: 6,
          paddingRight: 6,
          paddingTop: 7,
          paddingBottom: 7,
          borderRadius: 10,
        },
        children: [swatch, label],
        onClick: () => callbacks.onChangeColor(preset.hex, true),
      });
      presetButtons.set(preset.hex.toUpperCase(), btn);
      return btn;
    };

    const presetGrid = new xb.UIPanel({
      style: { width: '100%', flexDirection: 'column', gap: 6 },
      children: [
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 6 },
          children: BACKGROUND_PRESETS.slice(0, 4).map(makePresetButton),
        }),
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 6 },
          children: BACKGROUND_PRESETS.slice(4, 8).map(makePresetButton),
        }),
      ],
    });

    const previewSwatch = new xb.UIPanel({
      style: {
        width: 36,
        height: 36,
        borderRadius: 10,
        backgroundColor: DEFAULT_BACKGROUND_CONFIG.colorHex,
        borderColor: 'rgba(255, 255, 255, 0.45)',
        borderWidth: 1.5,
        flexShrink: 0,
      },
    });

    const applyHexFromInput = (raw: string, commit: boolean) => {
      const normalized = normalizeHex(raw);
      if (normalized) {
        this.statusText.text = `Colore attivo: ${normalized}`;
        this.statusText.style.color = UI_COLORS.textSecondary;
        callbacks.onChangeColor(normalized, true);
      } else if (commit) {
        this.statusText.text = 'Inserisci un codice esadecimale valido (es. #1E293B)';
        this.statusText.style.color = UI_COLORS.amberText;
      }
    };

    const hexInput = new xb.UITextInput({
      ariaLabel: 'Codice esadecimale colore sfondo',
      value: DEFAULT_BACKGROUND_CONFIG.colorHex.toUpperCase(),
      placeholder: '#RRGGBB',
      maxLength: 7,
      style: {
        flexGrow: 1,
        height: 36,
        fontSize: 13,
        paddingLeft: 10,
        paddingRight: 10,
        borderRadius: 10,
        backgroundColor: 'rgba(15, 23, 42, 0.72)',
        borderColor: 'rgba(255, 255, 255, 0.22)',
        borderWidth: 1,
        color: UI_COLORS.textPrimary,
      },
      onInput: (val) => {
        if (val.trim().replace(/^#/, '').length === 6) {
          applyHexFromInput(val, false);
        }
      },
      onChange: (val) => applyHexFromInput(val, true),
      onSubmit: (val) => applyHexFromInput(val, true),
    });

    const hexRow = new xb.UIPanel({
      style: {
        width: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
      },
      children: [previewSwatch, hexInput],
    });

    const hueValueText = new xb.UIText({
      text: `${initialHsl.h}°`,
      style: { fontSize: 12, fontWeight: 'bold', color: UI_COLORS.textPrimary },
    });
    const satValueText = new xb.UIText({
      text: `${initialHsl.s}%`,
      style: { fontSize: 12, fontWeight: 'bold', color: UI_COLORS.textPrimary },
    });
    const lightValueText = new xb.UIText({
      text: `${initialHsl.l}%`,
      style: { fontSize: 12, fontWeight: 'bold', color: UI_COLORS.textPrimary },
    });

    const handleHslSlide = () => {
      const hex = hslToHex(this.hue, this.sat, this.light);
      this.lastHex = hex;
      callbacks.onChangeColor(hex, true);
    };

    const hueSlider = new xb.UISlider({
      ariaLabel: 'Tonalità sfondo',
      min: 0,
      max: 360,
      step: 2,
      value: initialHsl.h,
      style: { width: '100%', height: 34 },
      onInput: (value) => {
        this.hue = Math.round(value);
        this.hueValueText.text = `${this.hue}°`;
        handleHslSlide();
      },
    });

    const satSlider = new xb.UISlider({
      ariaLabel: 'Saturazione sfondo',
      min: 0,
      max: 100,
      step: 2,
      value: initialHsl.s,
      style: { width: '100%', height: 34 },
      onInput: (value) => {
        this.sat = Math.round(value);
        this.satValueText.text = `${this.sat}%`;
        handleHslSlide();
      },
    });

    const lightSlider = new xb.UISlider({
      ariaLabel: 'Luminosità sfondo',
      min: 0,
      max: 100,
      step: 2,
      value: initialHsl.l,
      style: { width: '100%', height: 34 },
      onInput: (value) => {
        this.light = Math.round(value);
        this.lightValueText.text = `${this.light}%`;
        handleHslSlide();
      },
    });

    const makeSliderRow = (label: string, valueText: xb.UIText) =>
      new xb.UIPanel({
        style: {
          width: '100%',
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        },
        children: [
          new xb.UIText({
            text: label,
            style: { fontSize: 12, color: UI_COLORS.textSecondary },
          }),
          valueText,
        ],
      });

    const statusText = new xb.UIText({
      text: 'Modalità stanza trasparente attiva',
      style: { fontSize: 11, color: UI_COLORS.textMuted },
    });

    super({
      size: { width: 0.44, height: 'auto' },
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 9,
        padding: 16,
      },
      children: [
        headerRow,
        createSectionLabel('Modalità Sfondo'),
        modeRow,
        createSectionLabel('Colori Rapidi'),
        presetGrid,
        createSectionLabel('Colore Personalizzato (HEX o HSL)'),
        hexRow,
        makeSliderRow('Tonalità', hueValueText),
        hueSlider,
        makeSliderRow('Saturazione', satValueText),
        satSlider,
        makeSliderRow('Luminosità', lightValueText),
        lightSlider,
        statusText,
      ],
    });

    this.modeButtons = modeButtons;
    this.presetButtons = presetButtons;
    this.previewSwatch = previewSwatch;
    this.hexInput = hexInput;
    this.hueValueText = hueValueText;
    this.satValueText = satValueText;
    this.lightValueText = lightValueText;
    this.hueSlider = hueSlider;
    this.satSlider = satSlider;
    this.lightSlider = lightSlider;
    this.statusText = statusText;

    this.hue = initialHsl.h;
    this.sat = initialHsl.s;
    this.light = initialHsl.l;

    this.name = 'Pannello Selezione Sfondo';
    this.position.copy(BACKGROUND_CARD_POS);
    this.rotation.y = BACKGROUND_CARD_ROT_Y;

    this.syncConfig(DEFAULT_BACKGROUND_CONFIG);
  }

  syncConfig(config: BackgroundConfig): void {
    const normalizedHex =
      normalizeHex(config.colorHex) ?? DEFAULT_BACKGROUND_CONFIG.colorHex.toUpperCase();

    for (const [mode, btn] of this.modeButtons) {
      const active = mode === config.mode;
      btn.style.backgroundColor = active
        ? UI_COLORS.accentSoft
        : UI_COLORS.surfaceSubtle;
      btn.style.borderColor = active
        ? UI_COLORS.accentBorder
        : 'rgba(255, 255, 255, 0.14)';
      btn.style.borderWidth = active ? 1.5 : 1;
      btn.style.color = active ? '#ffffff' : UI_COLORS.textSecondary;
    }

    for (const [presetHex, btn] of this.presetButtons) {
      const active =
        config.mode === 'solid' && presetHex === normalizedHex;
      btn.style.backgroundColor = active
        ? UI_COLORS.accentSoft
        : UI_COLORS.surfaceSubtle;
      btn.style.borderColor = active
        ? UI_COLORS.accentBorder
        : 'rgba(255, 255, 255, 0.14)';
      btn.style.borderWidth = active ? 1.5 : 1;
    }

    this.previewSwatch.style.backgroundColor = normalizedHex;
    if (this.hexInput.value.toUpperCase() !== normalizedHex) {
      this.hexInput.value = normalizedHex;
    }

    if (normalizedHex !== this.lastHex) {
      const hsl = hexToHsl(normalizedHex);
      this.hue = hsl.h;
      this.sat = hsl.s;
      this.light = hsl.l;
      this.lastHex = normalizedHex;
    }

    this.hueSlider.value = this.hue;
    this.satSlider.value = this.sat;
    this.lightSlider.value = this.light;
    this.hueValueText.text = `${this.hue}°`;
    this.satValueText.text = `${this.sat}%`;
    this.lightValueText.text = `${this.light}%`;

    this.statusText.text =
      config.mode === 'passthrough'
        ? 'Sfondo trasparente nella stanza reale/simulata'
        : `Sfondo uniforme attivo · ${normalizedHex}`;
    this.statusText.style.color =
      config.mode === 'passthrough'
        ? UI_COLORS.textMuted
        : UI_COLORS.textSecondary;
  }
}
