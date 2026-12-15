import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WorkspaceIpcHandler } from '../../../../src/main/managers/ipc/WorkspaceIpcHandler';
import type { IpcHandlerDependencies } from '../../../../src/main/managers/ipc/types';
import { IPC_CHANNELS } from '../../../../src/shared/constants/ipc-channels';
import { createMockLogger, createMockStore } from '../../../helpers/mocks';

type InvokeHandler = (event: unknown, ...args: unknown[]) => unknown;

const { mockIpcMain, mockDialog } = vi.hoisted(() => {
    const mockIpcMain = {
        handle: vi.fn((channel: string, listener: InvokeHandler) => mockIpcMain._handlers.set(channel, listener)),
        removeHandler: vi.fn(),
        _handlers: new Map<string, InvokeHandler>(),
        _reset: () => mockIpcMain._handlers.clear(),
    };
    const mockDialog = {
        showOpenDialog: vi.fn(),
    };

    return { mockIpcMain, mockDialog };
});

vi.mock('electron', () => ({
    ipcMain: mockIpcMain,
    dialog: mockDialog,
}));

describe('WorkspaceIpcHandler', () => {
    let handler: WorkspaceIpcHandler;
    let projectRoot: string;
    let testRoot: string;
    let sender: { id: number; mainFrame: object; once: ReturnType<typeof vi.fn> };
    let mainWindow: { webContents: unknown; isDestroyed: ReturnType<typeof vi.fn> };
    let event: { sender: typeof sender; senderFrame: object };

    const invoke = async (channel: string, ipcEvent: unknown = event, ...args: unknown[]) => {
        const listener = mockIpcMain._handlers.get(channel);
        if (!listener) throw new Error(`No IPC handler registered for ${channel}`);
        return listener(ipcEvent, ...args);
    };

    beforeEach(async () => {
        vi.clearAllMocks();
        mockIpcMain._reset();
        testRoot = await mkdtemp(path.join(process.cwd(), 'tests/unit/main/.workspace-test-'));
        projectRoot = path.join(testRoot, 'project');
        await mkdir(path.join(projectRoot, 'src'), { recursive: true });
        await writeFile(path.join(projectRoot, 'src', 'index.ts'), 'export const value = 1;');
        await mkdir(path.join(projectRoot, 'node_modules'), { recursive: true });
        await writeFile(path.join(projectRoot, 'node_modules', 'ignored.js'), 'ignored');

        sender = { id: 21, mainFrame: {}, once: vi.fn() };
        mainWindow = { webContents: sender, isDestroyed: vi.fn().mockReturnValue(false) };
        event = { sender, senderFrame: sender.mainFrame };
        const dependencies = {
            store: createMockStore({}) as unknown as IpcHandlerDependencies['store'],
            logger: createMockLogger() as unknown as IpcHandlerDependencies['logger'],
            windowManager: {
                getMainWindow: vi.fn().mockReturnValue(mainWindow),
            },
        } as unknown as IpcHandlerDependencies;

        handler = new WorkspaceIpcHandler(dependencies);
        handler.register();
        vi.mocked(mockDialog.showOpenDialog).mockResolvedValue({ canceled: false, filePaths: [projectRoot] });
    });

    afterEach(async () => {
        handler.unregister();
        await rm(testRoot, { recursive: true, force: true });
    });

    it('only registers workspace request handlers', () => {
        expect([...mockIpcMain._handlers.keys()]).toEqual([
            IPC_CHANNELS.WORKSPACE_OPEN,
            IPC_CHANNELS.WORKSPACE_GET,
            IPC_CHANNELS.WORKSPACE_READ_FILE,
            IPC_CHANNELS.WORKSPACE_SAVE_FILE,
            IPC_CHANNELS.WORKSPACE_CREATE_FILE,
        ]);
    });

    it('opens a selected project and lists regular files while skipping generated folders', async () => {
        const info = (await invoke(IPC_CHANNELS.WORKSPACE_OPEN)) as {
            rootName: string;
            entries: { path: string; kind: string }[];
        };

        expect(mockDialog.showOpenDialog).toHaveBeenCalledWith(
            mainWindow,
            expect.objectContaining({
                properties: ['openDirectory'],
            })
        );
        expect(info.rootName).toBe('project');
        expect(info.entries).toContainEqual({ path: 'src', name: 'src', kind: 'directory', depth: 0 });
        expect(info.entries).toContainEqual({ path: 'src/index.ts', name: 'index.ts', kind: 'file', depth: 1 });
        expect(info.entries.some((entry) => entry.path.includes('node_modules'))).toBe(false);
        expect(sender.once).toHaveBeenCalledWith('destroyed', expect.any(Function));
    });

    it('reads and saves text files inside the selected project', async () => {
        await invoke(IPC_CHANNELS.WORKSPACE_OPEN);

        await expect(invoke(IPC_CHANNELS.WORKSPACE_READ_FILE, event, 'src/index.ts')).resolves.toBe(
            'export const value = 1;'
        );
        await invoke(IPC_CHANNELS.WORKSPACE_SAVE_FILE, event, 'src/index.ts', 'export const value = 2;');
        await expect(readFile(path.join(projectRoot, 'src', 'index.ts'), 'utf8')).resolves.toBe(
            'export const value = 2;'
        );
    });

    it('rejects files larger than the editor limit', async () => {
        await invoke(IPC_CHANNELS.WORKSPACE_OPEN);
        await writeFile(path.join(projectRoot, 'large.txt'), Buffer.alloc(1024 * 1024 + 1, 'a'));

        await expect(invoke(IPC_CHANNELS.WORKSPACE_READ_FILE, event, 'large.txt')).rejects.toThrow(
            'Files larger than 1 MB cannot be opened in the workspace.'
        );
    });

    it('does not overwrite binary files through the save IPC', async () => {
        await invoke(IPC_CHANNELS.WORKSPACE_OPEN);
        const binaryFile = path.join(projectRoot, 'image.bin');
        const originalContent = Buffer.from([0, 255, 17]);
        await writeFile(binaryFile, originalContent);

        await expect(invoke(IPC_CHANNELS.WORKSPACE_SAVE_FILE, event, 'image.bin', 'replacement')).rejects.toThrow(
            'This file is not valid UTF-8 text and cannot be edited here.'
        );
        await expect(readFile(binaryFile)).resolves.toEqual(originalContent);
    });

    it('creates new project-root files without overwriting existing files', async () => {
        await invoke(IPC_CHANNELS.WORKSPACE_OPEN);

        await expect(invoke(IPC_CHANNELS.WORKSPACE_CREATE_FILE, event, 'notes.md')).resolves.toBe('notes.md');
        await expect(readFile(path.join(projectRoot, 'notes.md'), 'utf8')).resolves.toBe('');
        await expect(invoke(IPC_CHANNELS.WORKSPACE_CREATE_FILE, event, 'src/index.ts')).rejects.toThrow();
        await expect(invoke(IPC_CHANNELS.WORKSPACE_CREATE_FILE, event, '../outside.txt')).rejects.toThrow(
            'Enter a file name without folder paths.'
        );
    });

    it('rejects unauthorized windows, traversal paths, and symlinks', async () => {
        const otherSender = { ...sender, id: 22 };
        await expect(
            invoke(IPC_CHANNELS.WORKSPACE_OPEN, { sender: otherSender, senderFrame: otherSender.mainFrame })
        ).rejects.toThrow('Workspace access is only available from the main application window.');
        expect(mockDialog.showOpenDialog).not.toHaveBeenCalled();

        await invoke(IPC_CHANNELS.WORKSPACE_OPEN);
        await expect(invoke(IPC_CHANNELS.WORKSPACE_READ_FILE, event, '../outside.txt')).rejects.toThrow(
            'Invalid project-relative file path.'
        );
        await expect(invoke(IPC_CHANNELS.WORKSPACE_READ_FILE, event, 'C:/outside.txt')).rejects.toThrow(
            'Invalid project-relative file path.'
        );

        const outsideFile = path.join(testRoot, 'outside.txt');
        await writeFile(outsideFile, 'outside data');
        await symlink(outsideFile, path.join(projectRoot, 'escape.txt'));
        await expect(invoke(IPC_CHANNELS.WORKSPACE_READ_FILE, event, 'escape.txt')).rejects.toThrow(
            'Only regular files inside the selected project folder can be edited.'
        );
    });

    it('returns null when the folder picker is canceled', async () => {
        vi.mocked(mockDialog.showOpenDialog).mockResolvedValue({ canceled: true, filePaths: [] });

        await expect(invoke(IPC_CHANNELS.WORKSPACE_OPEN)).resolves.toBeNull();
    });
});
