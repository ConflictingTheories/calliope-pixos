import { Copy } from 'lucide-react';
import { Button, ColorPicker, Input, SegmentedControl } from '@pixospritz/ui';

const EXPRESSIONS = ['neutral', 'smile', 'sad', 'angry', 'shocked', 'smirk'];
const SLOT_OPTIONS = [
  { value: 'left', label: 'Left' },
  { value: 'center', label: 'Center' },
  { value: 'right', label: 'Right' },
];

/**
 * Cast, Portrait, Expression & Voice tab for CharacterBuilderTool.
 * Configures how a character appears on the SpritzCut stage across games,
 * visual novels, animated podcasts, and diorama movies.
 */
export function CharacterCastTab({
  charData,
  packageImagePaths = [],
  packageAudioPaths = [],
  mutateChar,
  toast,
}) {
  const expressions = charData.expressions || {};
  const voiceProfile = charData.voiceProfile || {};
  const defaultSlot = charData.defaultSlot || 'left';
  const speakerColor = charData.speakerColor || '#5cc4ff';

  const handleCopyDirective = async () => {
    const id = (charData.id || 'HERO').toUpperCase();
    const parts = [`@char ${id}`];
    if (charData.sprite) parts.push(`sprite=${charData.sprite}`);
    if (charData.portrait) parts.push(`portrait=${charData.portrait}`);
    parts.push(`[slot=${defaultSlot}]`);
    const directive = parts.join(' ');
    try {
      await navigator.clipboard?.writeText?.(directive);
      toast?.success?.(`Copied: ${directive}`);
    } catch {
      toast?.info?.(directive);
    }
  };

  return (
    <div className="char-tab-stack">
      <section className="char-section">
        <div className="char-section__head">
          <h4>Stage Cast &amp; Portrait</h4>
          <Button size="small" variant="secondary" onClick={handleCopyDirective}>
            <Copy size={12} aria-hidden="true" /> Copy @char Directive
          </Button>
        </div>

        <div className="char-form-grid char-form-grid--2">
          <label className="char-field">
            <span>Default Portrait</span>
            <Input
              list="char-portrait-paths"
              value={charData.portrait || ''}
              onChange={e => mutateChar({ portrait: e.target.value })}
              placeholder="textures/portraits/hero.png"
            />
            {packageImagePaths.length > 0 && (
              <datalist id="char-portrait-paths">
                {packageImagePaths.map(p => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            )}
          </label>

          <div className="char-field">
            <span>Default Stage Slot</span>
            <SegmentedControl
              ariaLabel="Default stage slot"
              options={SLOT_OPTIONS}
              value={defaultSlot}
              onChange={slot => mutateChar({ defaultSlot: slot })}
              fullWidth
            />
          </div>
        </div>

        <div className="char-form-grid char-form-grid--2">
          <ColorPicker
            label="Speaker Nameplate Color"
            value={speakerColor}
            onChange={color => mutateChar({ speakerColor: color })}
            presets={['#5cc4ff', '#ffb82e', '#2fb36d', '#e056fd', '#f43f5e']}
          />

          <label className="char-field">
            <span>Voice Tag / Prefix</span>
            <Input
              value={voiceProfile.tag || ''}
              onChange={e =>
                mutateChar(prev => ({
                  ...prev,
                  voiceProfile: { ...(prev.voiceProfile || {}), tag: e.target.value },
                }))
              }
              placeholder="e.g. host_a, narrator"
            />
          </label>
        </div>

        <label className="char-field">
          <span>Sample Voice Clip</span>
          <Input
            list="char-audio-paths"
            value={voiceProfile.sampleAudio || ''}
            onChange={e =>
              mutateChar(prev => ({
                ...prev,
                voiceProfile: { ...(prev.voiceProfile || {}), sampleAudio: e.target.value },
              }))
            }
            placeholder="audio/voice/host_a_intro.wav"
          />
          {packageAudioPaths.length > 0 && (
            <datalist id="char-audio-paths">
              {packageAudioPaths.map(p => (
                <option key={p} value={p} />
              ))}
            </datalist>
          )}
        </label>
      </section>

      <section className="char-section">
        <div className="char-section__head">
          <h4>Expression Portraits</h4>
        </div>
        <div className="char-form-grid char-form-grid--2">
          {EXPRESSIONS.map(expr => (
            <label key={expr} className="char-field">
              <span style={{ textTransform: 'capitalize' }}>{expr}</span>
              <Input
                list="char-portrait-paths"
                aria-label={`${expr} portrait`}
                value={expressions[expr] || ''}
                onChange={e =>
                  mutateChar(prev => {
                    const nextExpr = { ...(prev.expressions || {}) };
                    if (e.target.value) nextExpr[expr] = e.target.value;
                    else delete nextExpr[expr];
                    return { ...prev, expressions: nextExpr };
                  })
                }
                placeholder={`textures/portraits/${charData.id || 'char'}_${expr}.png`}
              />
            </label>
          ))}
        </div>
      </section>
    </div>
  );
}
