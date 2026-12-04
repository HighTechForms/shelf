// The provider-neutral source interface from SPEC.md ("Sources").
// Nothing outside src/lib/sources/ should know which provider it talks to.

export type SourceKind = 'gdrive' | 'onedrive' | 'dropbox' | 'webdav';
export type BookFormat = 'epub' | 'pdf' | 'txt' | 'html' | 'mobi' | 'azw3' | 'fb2' | 'cbz';

export interface Account {
  name: string;
  email?: string;
}

export interface FolderRef {
  id: string;
  name: string;
}

export interface FileRef {
  id: string;
  name: string;
  size?: number;
}

export interface Entry {
  id: string;
  name: string;
  kind: 'folder' | 'book';
  format?: BookFormat;
  size?: number;
  modified: string;
  version: string; // etag or checksum
}

export interface DownloadOptions {
  range?: [number, number];
  onProgress?: (loaded: number, total?: number) => void;
  signal?: AbortSignal;
}

export interface SourceAdapter {
  kind: SourceKind;
  /** Interactive sign-in. Must be called from a user gesture (tap or click). */
  signIn(): Promise<Account>;
  /** A valid access token; renews silently where possible. */
  getToken(): Promise<string>;
  /** The top of the provider's tree, where the root-folder picker starts. */
  topFolder(): FolderRef;
  /** One level: folders and supported book files. */
  list(folder: FolderRef): Promise<Entry[]>;
  download(file: FileRef, opts?: DownloadOptions): Promise<Blob>;
  appData: {
    read(name: string): Promise<string | null>;
    write(name: string, body: string): Promise<void>;
    /** Files whose names start with `prefix`, with their last-modified time. */
    list(prefix: string): Promise<{ name: string; modified: string }[]>;
  };
}

/** Formats Shelf opens in v1. Everything else in a folder is hidden. */
export const SUPPORTED_FORMATS: readonly BookFormat[] = ['epub', 'pdf', 'txt', 'html'];

const EXTENSIONS: Record<string, BookFormat> = {
  epub: 'epub',
  pdf: 'pdf',
  txt: 'txt',
  htm: 'html',
  html: 'html',
  xhtml: 'html',
};

export function formatFromName(name: string): BookFormat | undefined {
  const ext = name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  return ext ? EXTENSIONS[ext] : undefined;
}

/** A file name without its book extension, for showing as a title. */
export function titleFromName(name: string): string {
  return name.replace(/\.(epub|pdf|txt|x?html?)$/i, '');
}

/** Thrown when a token can't be renewed without the user tapping something. */
export class ReconnectNeededError extends Error {
  constructor(message = 'Tap Reconnect to continue') {
    super(message);
    this.name = 'ReconnectNeededError';
  }
}
