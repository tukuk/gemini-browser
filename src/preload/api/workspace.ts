import { ipcRenderer } from 'electron';

import { IPC_CHANNELS } from '../../shared/constants/ipc-channels';
import type { ElectronAPI } from '../../shared/types';

export const workspaceAPI: Pick<
    ElectronAPI,
    'openWorkspace' | 'getWorkspace' | 'readWorkspaceFile' | 'saveWorkspaceFile' | 'createWorkspaceFile'
> = {
    openWorkspace: () => ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_OPEN),
    getWorkspace: () => ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_GET),
    readWorkspaceFile: (relativePath: string) => ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_READ_FILE, relativePath),
    saveWorkspaceFile: (relativePath: string, content: string) =>
        ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_SAVE_FILE, relativePath, content),
    createWorkspaceFile: (fileName: string) => ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_CREATE_FILE, fileName),
};
