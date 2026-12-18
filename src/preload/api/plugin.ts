import { ipcRenderer } from 'electron';
import { IPC_CHANNELS } from '../../shared/constants/ipc-channels';
import type { ElectronAPI } from '../../shared/types/ipc';
import type { PluginManifest } from '../../shared/types/plugin';

type PluginAPIKeys =
    | 'listPlugins'
    | 'installPluginFromFolder'
    | 'installPluginFromManifest'
    | 'togglePlugin'
    | 'uninstallPlugin'
    | 'readPluginEntry';

export const pluginAPI: Pick<ElectronAPI, PluginAPIKeys> = {
    listPlugins: () => ipcRenderer.invoke(IPC_CHANNELS.PLUGIN_LIST),
    installPluginFromFolder: () => ipcRenderer.invoke(IPC_CHANNELS.PLUGIN_INSTALL_FOLDER),
    installPluginFromManifest: (manifest: PluginManifest) =>
        ipcRenderer.invoke(IPC_CHANNELS.PLUGIN_INSTALL_MANIFEST, manifest),
    togglePlugin: (id: string, enabled: boolean) => ipcRenderer.invoke(IPC_CHANNELS.PLUGIN_TOGGLE, id, enabled),
    uninstallPlugin: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.PLUGIN_UNINSTALL, id),
    readPluginEntry: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.PLUGIN_READ_ENTRY, id),
};
