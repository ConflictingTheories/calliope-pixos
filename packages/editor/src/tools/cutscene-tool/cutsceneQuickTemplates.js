/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

export const QUICK_INSERT_TEMPLATES = [
  { label: 'Live Scene', template: '@mode live\n@backdrop none' },
  {
    label: 'Backdrop',
    template: '@mode backdrop\n@backdrop textures/room.png [fadeIn=500]',
  },
  { label: 'Live 3D', template: '@live3d on' },
  { label: 'Cam Zoom', template: '@camera zoom [distance=10] [duration=350]' },
  { label: 'Cam Focus', template: '@camera focus [x=5] [y=5] [duration=400]' },
  { label: 'Cam Roll', template: '@camera roll 12 [duration=350]' },
  { label: 'Cam Rail', template: '@camera rail (4,6,0) (10,6,0) (14,9,0) [duration=1400]' },
  { label: 'Cam Shake', template: '@camera shake [intensity=6] [duration=300]' },
  { label: 'Atmosphere', template: '@atmosphere dusk [duration=600]' },
  { label: 'Noir Mood', template: '@atmosphere noir [duration=600]' },
  { label: 'Fog', template: '@fog [color=#1e293b] [near=8] [far=28]' },
  { label: 'Bloom', template: '@bloom [intensity=0.8] [threshold=0.6]' },
  { label: 'Focal Shift', template: '@focal [distance=12] [blur=2.5]' },
  { label: 'Light', template: '@light [color=#fbbf24] [intensity=1.2]' },
  { label: 'Skybox', template: '@skybox twilight' },
  { label: 'VFX Burst', template: '@vfx fire [x=5] [y=5] [z=1] [count=48]' },
  { label: 'Screen Flash', template: '@flash [color=#ffffff,duration=200,intensity=0.85]' },
  { label: 'Hitstop', template: '@hitstop 140' },
  { label: 'Time Scale', template: '@timescale 0.35 [duration=400]' },
  { label: 'Walk Sprite', template: '@sprite npc walk 10 13 [duration=550,ease=smoothstep]' },
  {
    label: 'Sprite Path',
    template: '@sprite hero path (4,6) (8,5) (12,8) [duration=1200,ease=smoothstep]',
  },
  { label: 'Face Sprite', template: '@sprite hero face N' },
  { label: 'Character', template: '@char HERO sprite=characters/hero' },
  {
    label: 'Cast Slot',
    template: '@char HOST sprite=characters/host portrait=textures/portraits/host.png [slot=right]',
  },
  {
    label: 'Portrait',
    template: '@portrait HERO textures/portraits/hero.png [position=left,expression=neutral]',
  },
  {
    label: 'Cut-In',
    template: '@cutin HERO "Hold everything!" [position=right,expression=determined]',
  },
  { label: 'Voice Line', template: '@voice audio/voice/line_01.wav [actor=HOST]' },
  { label: 'Emotion', template: '@emotion HOST smile' },
  { label: 'Subtitle', template: '@subtitle "Caption text here" [speaker=HOST,duration=2500]' },
  {
    label: 'Speaker',
    template: '@speaker Guide [portrait=textures/portraits/guide.png]\nHello!',
  },
  { label: 'Bubble', template: '@bubble hero "!" [duration=900]' },
  {
    label: 'Branch Choice',
    template:
      '@choice "Ready to go" -> ready_branch | "Tell me more" -> info_branch\n@label ready_branch\nHERO: Let us move.\n@goto end_scene\n@label info_branch\nHERO: Explain the plan first.\n@label end_scene',
  },
  {
    label: 'If Flag',
    template:
      '@if quest_started\nHERO: We already began the quest.\n@else\nHERO: Let us get started.\n@endif',
  },
  {
    label: 'Parallel',
    template:
      '@parallel\n@camera zoom [distance=10] [duration=400]\n@vfx fire [x=5] [y=5] [z=1] [count=48]\n@endparallel',
  },
  { label: 'Label', template: '@label branch_a' },
  { label: 'Goto', template: '@goto end_scene' },
  { label: 'Zone Transition', template: '@zone next_zone [effect=fade,duration=500]' },
  { label: 'BGM', template: '@bgm audio/music/bgm_theme.wav [loop=true]' },
  { label: 'SFX', template: '@sfx audio/sfx/impact.wav' },
  { label: 'Set Flag', template: '@set briefing_done true' },
  { label: 'Run Script', template: '@script scripts/event.pxs' },
  { label: 'Wait', template: 'wait 1000' },
  { label: 'Wait Input', template: 'waitInput' },
  { label: 'Transition', template: '@transition fade [direction=out,duration=500]' },
];
