import { useEffect, useState } from 'react';
import registryService, { RegistryItemMeta } from '../services/registryService';
import { CollapsibleModule } from './CollapsibleModule';

type TabType = 'template' | 'voice-preset' | 'glossary';

const TAB_LABELS: Record<TabType, string> = {
  'template': '字幕模板',
  'voice-preset': '声音预设',
  'glossary': '术语库',
};

interface Props {
  onApplyTemplate?: (config: any) => void;
  onApplyVoicePreset?: (preset: any) => void;
  onApplyGlossary?: (glossary: any) => void;
}

export default function RegistryBrowser({ onApplyTemplate, onApplyVoicePreset, onApplyGlossary }: Props) {
  const [items, setItems] = useState<RegistryItemMeta[]>([]);
  const [activeTab, setActiveTab] = useState<TabType>('template');
  const [appliedItems, setAppliedItems] = useState<Set<string>>(new Set());

  useEffect(() => {
    registryService.getRegistry().then(catalog => setItems(catalog.items));
  }, []);

  const filtered = items.filter(i => i.type === activeTab);

  const handleApply = async (item: RegistryItemMeta) => {
    const detail = await registryService.getItem(item.type, item.name);
    if (item.type === 'template' && detail.config && onApplyTemplate) {
      const style = await registryService.applyTemplate(detail.config);
      onApplyTemplate(style);
    } else if (item.type === 'voice-preset' && detail.preset && onApplyVoicePreset) {
      const config = await registryService.applyVoicePreset(detail.preset);
      onApplyVoicePreset(config);
    } else if (item.type === 'glossary' && detail.glossary && onApplyGlossary) {
      const glossary = await registryService.applyGlossary(detail.glossary);
      onApplyGlossary(glossary);
    }
    setAppliedItems(prev => new Set(prev).add(item.name));
  };

  return (
    <CollapsibleModule title="注册表" icon="📦" defaultOpen={true}>
      <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', borderBottom: '1px solid #2a2a2e', paddingBottom: '8px' }}>
        {(Object.keys(TAB_LABELS) as TabType[]).map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            style={{
              padding: '6px 14px',
              borderRadius: '6px',
              fontSize: '13px',
              fontWeight: activeTab === tab ? 600 : 400,
              background: activeTab === tab ? '#3b82f6' : 'transparent',
              color: activeTab === tab ? '#fff' : '#71717a',
              border: 'none',
              cursor: 'pointer',
              transition: 'all 0.15s',
            }}
          >
            {TAB_LABELS[tab]}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '400px', overflowY: 'auto' }}>
        {filtered.length === 0 && (
          <div style={{ padding: '16px', textAlign: 'center', color: '#52525b', fontSize: '13px' }}>
            暂无{TAB_LABELS[activeTab]}
          </div>
        )}
        {filtered.map(item => (
          <div
            key={item.name}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 12px',
              borderRadius: '8px',
              border: '1px solid #2a2a2e',
              background: '#1e1e22',
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: '13px', fontWeight: 600, color: '#d4d4d8' }}>{item.name}</div>
              <div style={{ fontSize: '12px', color: '#71717a', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {item.description}
              </div>
              {item.tags.length > 0 && (
                <div style={{ display: 'flex', gap: '4px', marginTop: '4px', flexWrap: 'wrap' }}>
                  {item.tags.map(tag => (
                    <span key={tag} style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '4px', background: '#2a2a2e', color: '#71717a' }}>
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <button
              onClick={() => handleApply(item)}
              style={{
                marginLeft: '12px',
                padding: '5px 12px',
                borderRadius: '6px',
                fontSize: '12px',
                fontWeight: 500,
                border: '1px solid #3a3a3e',
                background: appliedItems.has(item.name) ? '#10b981' : '#2a2a2e',
                color: appliedItems.has(item.name) ? '#fff' : '#a1a1aa',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s',
              }}
            >
              {appliedItems.has(item.name) ? '已应用' : '应用'}
            </button>
          </div>
        ))}
      </div>
    </CollapsibleModule>
  );
}