import { SubtitleStyle, TTSEngineType } from '../types';

export interface RegistryItemMeta {
  name: string;
  type: 'template' | 'voice-preset' | 'glossary';
  path: string;
  description: string;
  tags: string[];
}

export interface RegistryCatalog {
  version: string;
  items: RegistryItemMeta[];
}

export interface TemplateConfig {
  fontSize: number;
  color: string;
  backgroundColor?: string;
  lineMode: 'single' | 'double';
  position?: 'top' | 'bottom';
  maxLines?: number;
  width: number;
}

export interface VoicePreset {
  primary: {
    engine: TTSEngineType;
    voice: string;
    language: string;
    speed?: number;
    pitch?: number;
  };
  fallback: {
    engine: TTSEngineType;
    voice: string;
    language: string;
    speed?: number;
    pitch?: number;
  };
}

export interface Glossary {
  [key: string]: string;
}

interface RegistryItemDetail {
  meta: RegistryItemMeta;
  config?: TemplateConfig;
  preset?: VoicePreset;
  glossary?: Glossary;
}

class RegistryService {
  private catalog: RegistryCatalog | null = null;
  private items = new Map<string, RegistryItemDetail>();

  async getRegistry(): Promise<RegistryCatalog> {
    if (this.catalog) return this.catalog;
    const res = await fetch('/registry/registry.json');
    const data: RegistryCatalog = await res.json();
    this.catalog = data;
    return data;
  }

  async getItem(type: string, name: string): Promise<RegistryItemDetail> {
    const key = `${type}/${name}`;
    if (this.items.has(key)) return this.items.get(key)!;

    const catalog = await this.getRegistry();
    const meta = catalog.items.find(i => i.type === type && i.name === name);
    if (!meta) throw new Error(`Registry item not found: ${type}/${name}`);

    const detail: RegistryItemDetail = { meta };

    if (type === 'template') {
      const res = await fetch(`/registry/templates/${name}/config.json`);
      detail.config = await res.json();
    } else if (type === 'voice-preset') {
      const res = await fetch(`/registry/voice-presets/${name}/preset.json`);
      detail.preset = await res.json();
    } else if (type === 'glossary') {
      const res = await fetch(`/registry/glossaries/${name}/glossary.json`);
      detail.glossary = await res.json();
    }

    this.items.set(key, detail);
    return detail;
  }

  async applyTemplate(template: TemplateConfig): Promise<Partial<SubtitleStyle>> {
    return {
      fontSize: template.fontSize,
      color: template.color,
      backgroundColor: template.backgroundColor,
      lineMode: template.lineMode,
      position: template.position,
      maxLines: template.maxLines,
      width: template.width,
    };
  }

  async applyVoicePreset(preset: VoicePreset): Promise<{
    engine: TTSEngineType;
    voice: string;
  }> {
    return {
      engine: preset.primary.engine,
      voice: preset.primary.voice,
    };
  }

  async applyGlossary(glossary: Glossary): Promise<Record<string, string>> {
    return glossary;
  }
}

export default new RegistryService();