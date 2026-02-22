# Embody UI

React frontend for controlling MetaHuman characters in Unreal Engine via Pixel Streaming DataChannel (WebRTC).

All command definitions are served from a Supabase Edge Function behind API key auth. **Zero command strings exist in this source code** — the frontend fetches button labels, slider configs, animation metadata, preset definitions, and command templates from the API at runtime, then fills in parameter values client-side.

## Architecture

```
Browser (this UI)
    |
    | fetch command definitions (x-api-key + anon key)
    v
Supabase Edge Function
    |
    | returns JSON command specs
    v
Browser builds commands from templates
    |
    | sends filled commands via WebRTC DataChannel
    v
Unreal Engine (Pixel Streaming)
    |
    | executes blueprint logic on MetaHuman
    v
Live 3D scene
```

## Components

| Component | API Paths | What it controls |
|-----------|-----------|-----------------|
| `CameraControl` | `Camera-Controller/*` (4 paths) | Camera angles, animated cameras, full manual control, view modes |
| `MetaHumanPresets` | `Customization/MetaHuman Presets`, `Customization/Character-Defaults`, + all customization APIs | Character body switching, hair/outfit auto-equip, factory reset to defaults |
| `SkinCustomization` | `Customization/Skin` | Skin tone slider |
| `EyesCustomization` | `Customization/Eyes/*` (3 paths) | Pupil, iris, sclera parameters, eye presets, animated eye effects |
| `MakeupCustomization` | `Customization/Makeup/*` (3 paths) | Lipstick, blush, eyeliner — float params and color params, presets, animations |
| `HairCustomization` | `Customization/Hair/*` (3 paths) | Hair style, color channels, float params, dye colors, presets, animations |
| `ClothingCustomization` | `Customization/Clothing/*` (2 paths) | Equip tops/bottoms/shoes, skin textures, custom textures, outfit presets |
| `EmotionControl` | `Emotion` | 22 face emotions with strength, blend weight, and blend mode |
| `PostProcessing` | `Post-Processing/*` (13 paths) | Bloom, exposure, chromatic aberration, grain, vignette, color grading, LUTs, animated effects |
| `TTSControl` | `TTS/*` (11 paths) | ElevenLabs TTS with voice selection, emotion, custom audio (BYOB), narration/subtitle toggles |
| `SceneBuilder` | `Scenes/*` (5 paths) | Environment presets, object spawning (300+ objects), transform controls, lighting, backgrounds, procedural rocks |

## Setup

```bash
npm install
cp .env.example .env
```

Fill in `.env`:
```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
VITE_API_KEY=your-api-key
```

```bash
npm run dev
```

## API Key Requirement

All API calls require two headers:
- `apikey` — Supabase anon key (gateway auth)
- `x-api-key` — Custom API key (validated against `api_keys` table)

Without valid keys, every component shows a loading error. Keys are distributed separately with the game build, not stored in this repo.

## Tech Stack

- React 19 + TypeScript + Vite
- No external UI libraries — all controls are native HTML elements
- Supabase Edge Functions (Deno) for command data API
- 48 API paths serving command definitions across all components
