import { ipcRenderer } from 'electron';

import { IPC_CHANNELS } from '../../shared/constants/ipc-channels';
import type { ElectronAPI, WorkspaceTaskEvent } from '../../shared/types';
import { createSubscription } from '../createSubscription';

export const workspaceAPI: Pick<
    ElectronAPI,
    | 'openWorkspace'
    | 'getWorkspace'
    | 'readWorkspaceFile'
    | 'saveWorkspaceFile'
    | 'createWorkspaceFile'
    | 'getWorkspaceScripts'
    | 'runWorkspaceScript'
    | 'openWorkspaceTerminal'
    | 'writeWorkspaceTerminal'
    | 'toggleWorkspaceDevTools'
    | 'stopWorkspaceScript'
    | 'prepareWorkspacePreview'
    | 'onWorkspaceTaskEvent'
> = {
    openWorkspace: () => ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_OPEN),
    getWorkspace: () => ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_GET),
    readWorkspaceFile: (relativePath: string) => ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_READ_FILE, relativePath),
    saveWorkspaceFile: (relativePath: string, content: string) =>
        ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_SAVE_FILE, relativePath, content),
    createWorkspaceFile: (fileName: string) => ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_CREATE_FILE, fileName),
    getWorkspaceScripts: () => ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_GET_SCRIPTS),
    runWorkspaceScript: (scriptName: string, runId: string) =>
        ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_RUN_SCRIPT, scriptName, runId),
    openWorkspaceTerminal: (runId: string) => ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_OPEN_TERMINAL, runId),
    writeWorkspaceTerminal: (runId: string, input: string) =>
        ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_WRITE_TERMINAL, runId, input),
    toggleWorkspaceDevTools: () => ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_TOGGLE_DEVTOOLS),
    stopWorkspaceScript: (runId: string) => ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_STOP_SCRIPT, runId),
    prepareWorkspacePreview: (url: string) => ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_PREPARE_PREVIEW, url),
    onWorkspaceTaskEvent: createSubscription<WorkspaceTaskEvent>(IPC_CHANNELS.WORKSPACE_TASK_EVENT),
};
