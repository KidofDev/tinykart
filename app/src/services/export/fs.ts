import { File, Paths } from 'expo-file-system';

/** Writes a text file in the cache directory and returns its file:// URI. */
export async function writeCacheFile(name: string, content: string): Promise<string> {
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(content);
  return file.uri;
}

export async function readTextFile(uri: string): Promise<string> {
  return new File(uri).text();
}
