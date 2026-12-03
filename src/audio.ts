let sharedContext: AudioContext | null = null;

function context(): AudioContext {
  if (!sharedContext) sharedContext = new AudioContext();
  return sharedContext;
}

/**
 * Fallback decoding for containers the worker cannot parse itself
 * (M4A, FLAC, OGG, Opus, …). decodeAudioData is asynchronous and runs
 * natively off the main thread, so it does not block the UI.
 */
export async function decodeFile(file: File): Promise<AudioBuffer> {
  const data = await file.arrayBuffer();
  return await context().decodeAudioData(data);
}
