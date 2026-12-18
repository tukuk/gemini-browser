import { promises as fs } from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';

import { IPC_CHANNELS } from '../../../shared/constants/ipc-channels';
import type { InstalledPlugin, PluginManifest } from '../../../shared/types/plugin';
import { BaseIpcHandler } from './BaseIpcHandler';

const PLUGIN_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{1,63}$/i;
const MAX_ENTRY_BYTES = 512 * 1024;

const BUILTIN_PLUGINS: PluginManifest[] = [
    {
        id: 'builtin.code-formatter',
        name: 'Code Formatter & Beautifier',
        version: '1.0.0',
        description: 'Format JSON, JavaScript, TypeScript, HTML, and CSS documents inside the IDE Studio.',
        author: 'Ruang Studio',
        category: 'coding',
        contributes: {
            commands: [
                {
                    id: 'formatter.formatDocument',
                    title: 'Format Active Document',
                    description: 'Prettify JSON or clean up trailing whitespace and indentation',
                    shortcut: 'Alt+Shift+F',
                    action: 'builtin:format-document',
                },
            ],
            toolbarActions: [
                {
                    id: 'formatter.toolbar',
                    label: 'Format',
                    icon: '✨',
                    commandId: 'formatter.formatDocument',
                },
            ],
        },
    },
    {
        id: 'builtin.snippets-pack',
        name: 'Coding Snippets Pack',
        version: '1.0.0',
        description: 'Quick boilerplate snippets for React, TypeScript, Python, and HTML.',
        author: 'Ruang Studio',
        category: 'coding',
        contributes: {
            snippets: [
                {
                    id: 'snippet.react-fc',
                    label: 'React Functional Component',
                    language: 'tsx',
                    description: 'TypeScript React component with props',
                    code: `interface Props {\n    title: string;\n}\n\nexport function MyComponent({ title }: Props) {\n    return (\n        <div className="container">\n            <h1>{title}</h1>\n        </div>\n    );\n}\n`,
                },
                {
                    id: 'snippet.ts-async',
                    label: 'Async Try/Catch Function',
                    language: 'typescript',
                    description: 'Async helper with error handling',
                    code: `export async function fetchData<T>(url: string): Promise<T> {\n    try {\n        const response = await fetch(url);\n        if (!response.ok) {\n            throw new Error(\`HTTP \${response.status}\`);\n        }\n        return (await response.json()) as T;\n    } catch (error) {\n        console.error('Request failed:', error);\n        throw error;\n    }\n}\n`,
                },
                {
                    id: 'snippet.py-main',
                    label: 'Python Main Script',
                    language: 'python',
                    description: 'Python CLI entry point',
                    code: `def main() -> None:\n    print("Hello from Ruang IDE Studio!")\n\n\nif __name__ == "__main__":\n    main()\n`,
                },
                {
                    id: 'snippet.html5',
                    label: 'HTML5 Boilerplate',
                    language: 'html',
                    description: 'Minimal responsive HTML5 page',
                    code: `<!DOCTYPE html>\n<html lang="en">\n<head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>Document</title>\n</head>\n<body>\n    <main id="app"></main>\n</body>\n</html>\n`,
                },
            ],
        },
    },
    {
        id: 'builtin.studio-themes',
        name: 'Studio Themes Pack',
        version: '1.0.0',
        description: 'Additional color accents and editor themes for IDE Studio.',
        author: 'Ruang Studio',
        category: 'theme',
        contributes: {
            themes: [
                {
                    id: 'theme.default',
                    name: 'Ruang Default',
                    background: '#0f172a',
                    foreground: '#e2e8f0',
                    accent: '#38bdf8',
                },
                {
                    id: 'theme.midnight-neon',
                    name: 'Midnight Neon',
                    background: '#09090b',
                    foreground: '#f4f4f5',
                    accent: '#a855f7',
                },
                {
                    id: 'theme.emerald-forest',
                    name: 'Emerald Forest',
                    background: '#061a14',
                    foreground: '#ecfdf5',
                    accent: '#10b981',
                },
            ],
        },
    },
    {
        id: 'builtin.ai-coding-tools',
        name: 'Gemini AI Coding Tools',
        version: '1.0.0',
        description: 'AI-powered code explanation, refactoring, bug detection, and unit test generation.',
        author: 'Ruang Studio',
        category: 'ai',
        contributes: {
            aiTools: [
                {
                    id: 'ai.explain',
                    title: 'Explain Code',
                    description: 'Explain what the active file does step by step',
                    promptTemplate: 'Explain the following {{language}} code from `{{filename}}` clearly and concisely:\n\n```{{language}}\n{{code}}\n```',
                },
                {
                    id: 'ai.refactor',
                    title: 'Refactor & Clean Up',
                    description: 'Suggest cleaner structure and best practices',
                    promptTemplate: 'Refactor the following {{language}} code from `{{filename}}` for better readability, performance, and maintainability:\n\n```{{language}}\n{{code}}\n```',
                },
                {
                    id: 'ai.bugs',
                    title: 'Find Bugs',
                    description: 'Inspect for edge cases, security issues, or bugs',
                    promptTemplate: 'Review the following {{language}} code from `{{filename}}` for potential bugs, edge cases, or security issues:\n\n```{{language}}\n{{code}}\n```',
                },
                {
                    id: 'ai.tests',
                    title: 'Generate Unit Tests',
                    description: 'Create unit tests for the active file',
                    promptTemplate: 'Write comprehensive unit tests for the following {{language}} code from `{{filename}}`:\n\n```{{language}}\n{{code}}\n```',
                },
            ],
        },
    },
];

interface PluginStateFile {
    disabled?: string[];
}

export class PluginIpcHandler extends BaseIpcHandler {
    private getPluginsDir(): string {
        return path.join(app.getPath('userData'), 'plugins');
    }

    private getStateFilePath(): string {
        return path.join(this.getPluginsDir(), 'plugins-state.json');
    }

    register(): void {
        ipcMain.handle(IPC_CHANNELS.PLUGIN_LIST, () => this.run('list plugins', () => this.listPlugins()));
        ipcMain.handle(IPC_CHANNELS.PLUGIN_INSTALL_FOLDER, (event) =>
            this.run('install plugin from folder', () => this.installPluginFromFolder(event))
        );
        ipcMain.handle(IPC_CHANNELS.PLUGIN_INSTALL_MANIFEST, (_event, manifest: unknown) =>
            this.run('install plugin from manifest', () => this.installPluginFromManifest(manifest))
        );
        ipcMain.handle(IPC_CHANNELS.PLUGIN_TOGGLE, (_event, id: unknown, enabled: unknown) =>
            this.run('toggle plugin', () => this.togglePlugin(id, enabled))
        );
        ipcMain.handle(IPC_CHANNELS.PLUGIN_UNINSTALL, (_event, id: unknown) =>
            this.run('uninstall plugin', () => this.uninstallPlugin(id))
        );
        ipcMain.handle(IPC_CHANNELS.PLUGIN_READ_ENTRY, (_event, id: unknown) =>
            this.run('read plugin entry', () => this.readPluginEntry(id))
        );
    }

    unregister(): void {
        ipcMain.removeHandler(IPC_CHANNELS.PLUGIN_LIST);
        ipcMain.removeHandler(IPC_CHANNELS.PLUGIN_INSTALL_FOLDER);
        ipcMain.removeHandler(IPC_CHANNELS.PLUGIN_INSTALL_MANIFEST);
        ipcMain.removeHandler(IPC_CHANNELS.PLUGIN_TOGGLE);
        ipcMain.removeHandler(IPC_CHANNELS.PLUGIN_UNINSTALL);
        ipcMain.removeHandler(IPC_CHANNELS.PLUGIN_READ_ENTRY);
    }

    private async run<T>(operation: string, action: () => Promise<T>): Promise<T> {
        try {
            return await action();
        } catch (error) {
            this.handleError(operation, error);
            throw error;
        }
    }

    private async ensurePluginsDir(): Promise<string> {
        const dir = this.getPluginsDir();
        await fs.mkdir(dir, { recursive: true });
        return dir;
    }

    private async readDisabledSet(): Promise<Set<string>> {
        try {
            const raw = await fs.readFile(this.getStateFilePath(), 'utf8');
            const parsed = JSON.parse(raw) as PluginStateFile;
            return new Set(Array.isArray(parsed.disabled) ? parsed.disabled : []);
        } catch {
            return new Set();
        }
    }

    private async writeDisabledSet(disabled: Set<string>): Promise<void> {
        await this.ensurePluginsDir();
        const payload: PluginStateFile = { disabled: Array.from(disabled) };
        await fs.writeFile(this.getStateFilePath(), JSON.stringify(payload, null, 2), 'utf8');
    }

    private validateManifest(raw: unknown): PluginManifest {
        if (!raw || typeof raw !== 'object') {
            throw new Error('Plugin manifest must be a JSON object.');
        }
        const candidate = raw as Partial<PluginManifest>;
        if (typeof candidate.id !== 'string' || !PLUGIN_ID_PATTERN.test(candidate.id.trim())) {
            throw new Error('Plugin manifest requires a valid "id" (alphanumeric, dots, hyphens, underscores).');
        }
        if (typeof candidate.name !== 'string' || !candidate.name.trim()) {
            throw new Error('Plugin manifest requires a non-empty "name".');
        }
        return {
            id: candidate.id.trim(),
            name: candidate.name.trim(),
            version: typeof candidate.version === 'string' && candidate.version.trim() ? candidate.version.trim() : '1.0.0',
            description: typeof candidate.description === 'string' ? candidate.description : '',
            author: typeof candidate.author === 'string' ? candidate.author : 'Local Author',
            category:
                candidate.category === 'coding' ||
                candidate.category === 'theme' ||
                candidate.category === 'ai' ||
                candidate.category === 'productivity' ||
                candidate.category === 'general'
                    ? candidate.category
                    : 'general',
            main: typeof candidate.main === 'string' ? candidate.main : undefined,
            contributes: candidate.contributes && typeof candidate.contributes === 'object' ? candidate.contributes : {},
        };
    }

    private async listPlugins(): Promise<InstalledPlugin[]> {
        const disabled = await this.readDisabledSet();
        const result: InstalledPlugin[] = BUILTIN_PLUGINS.map((manifest) => ({
            manifest,
            enabled: !disabled.has(manifest.id),
            source: 'builtin',
            installedAt: 'builtin',
        }));

        const pluginsDir = await this.ensurePluginsDir();
        const entries = await fs.readdir(pluginsDir, { withFileTypes: true });
        for (const entry of entries) {
            if (!entry.isDirectory()) continue;
            const pluginPath = path.join(pluginsDir, entry.name);
            const manifestPath = await this.findManifestPath(pluginPath);
            if (!manifestPath) continue;
            try {
                const raw = await fs.readFile(manifestPath, 'utf8');
                const manifest = this.validateManifest(JSON.parse(raw));
                const stats = await fs.stat(manifestPath);
                result.push({
                    manifest,
                    enabled: !disabled.has(manifest.id),
                    source: 'local',
                    path: pluginPath,
                    installedAt: stats.mtime.toISOString(),
                });
            } catch (error) {
                result.push({
                    manifest: {
                        id: entry.name,
                        name: entry.name,
                        version: '0.0.0',
                        description: 'Failed to load plugin manifest',
                        category: 'general',
                    },
                    enabled: false,
                    source: 'local',
                    path: pluginPath,
                    installedAt: new Date().toISOString(),
                    error: error instanceof Error ? error.message : 'Invalid manifest',
                });
            }
        }

        return result;
    }

    private async findManifestPath(folderPath: string): Promise<string | null> {
        for (const filename of ['plugin.json', 'manifest.json']) {
            const candidate = path.join(folderPath, filename);
            try {
                await fs.access(candidate);
                return candidate;
            } catch {
                // Continue checking next manifest name
            }
        }
        return null;
    }

    private async installPluginFromFolder(event: IpcMainInvokeEvent): Promise<InstalledPlugin | null> {
        const window = BrowserWindow.fromWebContents(event.sender);
        if (!window) {
            throw new Error('Could not resolve browser window for plugin dialog.');
        }
        const selection = await dialog.showOpenDialog(window, {
            title: 'Select Plugin Folder (containing plugin.json)',
            properties: ['openDirectory'],
        });
        if (selection.canceled || !selection.filePaths[0]) {
            return null;
        }

        const sourceDir = await fs.realpath(selection.filePaths[0]);
        const manifestPath = await this.findManifestPath(sourceDir);
        if (!manifestPath) {
            throw new Error('Selected folder does not contain a plugin.json or manifest.json file.');
        }

        const raw = await fs.readFile(manifestPath, 'utf8');
        const manifest = this.validateManifest(JSON.parse(raw));

        const pluginsDir = await this.ensurePluginsDir();
        const targetDir = path.join(pluginsDir, manifest.id);
        await fs.rm(targetDir, { recursive: true, force: true });
        await fs.cp(sourceDir, targetDir, { recursive: true });

        return {
            manifest,
            enabled: true,
            source: 'local',
            path: targetDir,
            installedAt: new Date().toISOString(),
        };
    }

    private async installPluginFromManifest(rawManifest: unknown): Promise<InstalledPlugin> {
        const manifest = this.validateManifest(rawManifest);
        const pluginsDir = await this.ensurePluginsDir();
        const targetDir = path.join(pluginsDir, manifest.id);
        await fs.mkdir(targetDir, { recursive: true });
        await fs.writeFile(path.join(targetDir, 'plugin.json'), JSON.stringify(manifest, null, 2), 'utf8');

        return {
            manifest,
            enabled: true,
            source: 'local',
            path: targetDir,
            installedAt: new Date().toISOString(),
        };
    }

    private async togglePlugin(id: unknown, enabled: unknown): Promise<boolean> {
        if (typeof id !== 'string' || !id.trim()) {
            throw new Error('Plugin ID must be a non-empty string.');
        }
        const disabled = await this.readDisabledSet();
        if (enabled) {
            disabled.delete(id);
        } else {
            disabled.add(id);
        }
        await this.writeDisabledSet(disabled);
        return Boolean(enabled);
    }

    private async uninstallPlugin(id: unknown): Promise<void> {
        if (typeof id !== 'string' || !PLUGIN_ID_PATTERN.test(id)) {
            throw new Error('Invalid plugin ID.');
        }
        const pluginsDir = await this.ensurePluginsDir();
        const targetDir = path.join(pluginsDir, id);
        await fs.rm(targetDir, { recursive: true, force: true });
        const disabled = await this.readDisabledSet();
        disabled.delete(id);
        await this.writeDisabledSet(disabled);
    }

    private async readPluginEntry(id: unknown): Promise<string | null> {
        if (typeof id !== 'string' || !PLUGIN_ID_PATTERN.test(id)) {
            return null;
        }
        const pluginsDir = await this.ensurePluginsDir();
        const pluginDir = path.join(pluginsDir, id);
        const manifestPath = await this.findManifestPath(pluginDir);
        if (!manifestPath) return null;

        const manifest = this.validateManifest(JSON.parse(await fs.readFile(manifestPath, 'utf8')));
        if (!manifest.main) return null;

        const entryPath = path.resolve(pluginDir, manifest.main);
        if (!entryPath.startsWith(pluginDir + path.sep)) {
            throw new Error('Plugin entry path escapes plugin directory.');
        }
        const stats = await fs.stat(entryPath);
        if (stats.size > MAX_ENTRY_BYTES) {
            throw new Error('Plugin entry file is too large.');
        }
        return fs.readFile(entryPath, 'utf8');
    }
}
