const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
const API_KEY = import.meta.env.VITE_API_KEY as string;

export async function fetchCommands(path: string): Promise<unknown> {
  const url = `${SUPABASE_URL}/functions/v1/commands?path=${encodeURIComponent(path)}`;
  const res = await fetch(url, {
    headers: { apikey: SUPABASE_ANON_KEY, 'x-api-key': API_KEY },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch commands for ${path}: ${res.status}`);
  }
  return res.json();
}

export async function fetchAllPaths(): Promise<string[]> {
  const url = `${SUPABASE_URL}/functions/v1/commands`;
  const res = await fetch(url, {
    headers: { apikey: SUPABASE_ANON_KEY, 'x-api-key': API_KEY },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch command paths: ${res.status}`);
  }
  const data = await res.json();
  return data.paths;
}

export interface TextureEntry {
  name: string;
  path: string;
  signedUrl: string;
}

export interface CharacterTextures {
  defaults: { face?: TextureEntry; body?: TextureEntry };
  presets: TextureEntry[];
}

export async function fetchTextures(): Promise<Record<string, CharacterTextures>> {
  const url = `${SUPABASE_URL}/functions/v1/textures`;
  const res = await fetch(url, {
    headers: { apikey: SUPABASE_ANON_KEY, 'x-api-key': API_KEY },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch textures: ${res.status}`);
  }
  const data = await res.json();
  return data.characters;
}
