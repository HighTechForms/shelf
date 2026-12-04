import type { SourceAdapter, FolderRef, FileRef, DownloadOptions } from '../types';
import { signInInteractive, getToken } from './auth';
import { about, listFolder, downloadFile, appDataRead, appDataWrite, appDataList } from './api';

export const gdrive: SourceAdapter = {
  kind: 'gdrive',
  signIn: () => signInInteractive(about),
  getToken: () => getToken(),
  topFolder: () => ({ id: 'root', name: 'My Drive' }),
  list: (folder: FolderRef) => listFolder(folder.id),
  download: (file: FileRef, opts?: DownloadOptions) => downloadFile(file.id, opts),
  appData: { read: appDataRead, write: appDataWrite, list: appDataList },
};
