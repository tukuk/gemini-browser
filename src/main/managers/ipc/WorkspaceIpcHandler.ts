import { constants as fsConstants } from 'node:fs';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';

import type { WorkspaceFileEntry, WorkspaceInfo } from '../../../shared/types/workspace';
import { IPC_CHANNELS } from '../../../shared/constants/ipc-channels';
import { BaseIpcHandler } from './BaseIpcHandler';

const MAX_FILE_BYTES = 1024 * 1024;
const MAX_WORKSPACE_ENTRIES = 4000;
const MAX_DIRECTORY_DEPTH = 8;
const SKIPPED_DIRECTORIES = new Set(['.git', 'node_modules', 'dist', 'build', 'coverage', '.next', '.cache', 'target']);

export class WorkspaceIpcHandler extends BaseIpcHandler {
    private readonly workspaceRoots = new Map<number, string>();
    private readonly sendersWithCleanup = new Set<number>();

    register(): void {
        ipcMain.handle(IPC_CHANNELS.WORKSPACE_OPEN, (event) =>
            this.run('open workspace', () => this.openWorkspace(event))
        );
        ipcMain.handle(IPC_CHANNELS.WORKSPACE_GET, (event) =>
            this.run('get workspace', () => this.getWorkspace(event))
        );
        ipcMain.handle(IPC_CHANNELS.WORKSPACE_READ_FILE, (event, relativePath: unknown) =>
            this.run('read workspace file', () => this.readWorkspaceFile(event, relativePath))
        );
        ipcMain.handle(IPC_CHANNELS.WORKSPACE_SAVE_FILE, (event, relativePath: unknown, content: unknown) =>
            this.run('save workspace file', () => this.saveWorkspaceFile(event, relativePath, content))
        );
        ipcMain.handle(IPC_CHANNELS.WORKSPACE_CREATE_FILE, (event, fileName: unknown) =>
            this.run('create workspace file', () => this.createWorkspaceFile(event, fileName))
        );
    }

    unregister(): void {
        ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_OPEN);
        ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_GET);
        ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_READ_FILE);
        ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_SAVE_FILE);
        ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_CREATE_FILE);
        this.workspaceRoots.clear();
        this.sendersWithCleanup.clear();
    }

    private async run<T>(operation: string, action: () => Promise<T>): Promise<T> {
        try {
            return await action();
        } catch (error) {
            this.handleError(operation, error);
            throw error;
        }
    }

    private async openWorkspace(event: IpcMainInvokeEvent): Promise<WorkspaceInfo | null> {
        const window = this.getAuthorizedWindow(event);
        const selection = await dialog.showOpenDialog(window, {
            title: 'Open Project Folder',
            properties: ['openDirectory'],
        });

        if (selection.canceled || !selection.filePaths[0]) {
            return null;
        }

        const root = await fs.realpath(selection.filePaths[0]);
        const rootStats = await fs.stat(root);
        if (!rootStats.isDirectory()) {
            throw new Error('The selected project path is not a folder.');
        }

        this.workspaceRoots.set(event.sender.id, root);
        if (!this.sendersWithCleanup.has(event.sender.id)) {
            this.sendersWithCleanup.add(event.sender.id);
            event.sender.once('destroyed', () => {
                this.workspaceRoots.delete(event.sender.id);
                this.sendersWithCleanup.delete(event.sender.id);
            });
        }
        return this.createWorkspaceInfo(root);
    }

    private async getWorkspace(event: IpcMainInvokeEvent): Promise<WorkspaceInfo | null> {
        this.getAuthorizedWindow(event);
        const root = this.workspaceRoots.get(event.sender.id);
        return root ? this.createWorkspaceInfo(root) : null;
    }

    private async readWorkspaceFile(event: IpcMainInvokeEvent, relativePath: unknown): Promise<string> {
        const root = this.getWorkspaceRoot(event);
        const target = await this.resolveWorkspaceFile(root, relativePath);
        return (await this.readTextFile(target)).toString('utf8');
    }

    private async saveWorkspaceFile(event: IpcMainInvokeEvent, relativePath: unknown, content: unknown): Promise<void> {
        if (
            typeof content !== 'string' ||
            content.includes('\0') ||
            Buffer.byteLength(content, 'utf8') > MAX_FILE_BYTES
        ) {
            throw new Error('Workspace edits must be text no larger than 1 MB.');
        }

        const root = this.getWorkspaceRoot(event);
        const target = await this.resolveWorkspaceFile(root, relativePath);
        await this.readTextFile(target);
        const noFollow = process.platform === 'win32' ? 0 : fsConstants.O_NOFOLLOW;
        const flags = fsConstants.O_RDWR | noFollow;
        const file = await fs.open(target, flags);
        try {
            await file.truncate(0);
            await file.writeFile(content, 'utf8');
        } finally {
            await file.close();
        }
    }

    private async createWorkspaceFile(event: IpcMainInvokeEvent, fileName: unknown): Promise<string> {
        const root = this.getWorkspaceRoot(event);
        if (
            typeof fileName !== 'string' ||
            fileName.length === 0 ||
            fileName.length > 120 ||
            fileName.trim() !== fileName ||
            fileName === '.' ||
            fileName === '..' ||
            fileName.includes('/') ||
            fileName.includes('\\') ||
            fileName.includes('\0')
        ) {
            throw new Error('Enter a file name without folder paths.');
        }

        const target = path.join(root, fileName);
        const file = await fs.open(target, 'wx');
        await file.close();
        return fileName;
    }

    private getWorkspaceRoot(event: IpcMainInvokeEvent): string {
        this.getAuthorizedWindow(event);
        const root = this.workspaceRoots.get(event.sender.id);
        if (!root) {
            throw new Error('Choose a project folder before using the workspace.');
        }
        return root;
    }

    private getAuthorizedWindow(event: IpcMainInvokeEvent) {
        const window = this.deps.windowManager.getMainWindow();
        if (
            !window ||
            window.isDestroyed() ||
            window.webContents !== event.sender ||
            event.senderFrame !== event.sender.mainFrame
        ) {
            throw new Error('Workspace access is only available from the main application window.');
        }
        return window;
    }

    private async createWorkspaceInfo(root: string): Promise<WorkspaceInfo> {
        const entries: WorkspaceFileEntry[] = [];
        let truncated = false;

        const visit = async (directory: string, relativeDirectory: string, depth: number): Promise<void> => {
            if (depth > MAX_DIRECTORY_DEPTH || entries.length >= MAX_WORKSPACE_ENTRIES) {
                truncated = true;
                return;
            }

            const children = await fs.readdir(directory, { withFileTypes: true });
            children.sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }));

            for (const child of children) {
                if (entries.length >= MAX_WORKSPACE_ENTRIES) {
                    truncated = true;
                    return;
                }

                const childPath = relativeDirectory ? `${relativeDirectory}/${child.name}` : child.name;
                if (child.isDirectory()) {
                    if (SKIPPED_DIRECTORIES.has(child.name)) {
                        continue;
                    }
                    entries.push({ path: childPath, name: child.name, kind: 'directory', depth });
                    if (depth < MAX_DIRECTORY_DEPTH) {
                        await visit(path.join(directory, child.name), childPath, depth + 1);
                    } else {
                        truncated = true;
                    }
                } else if (child.isFile()) {
                    entries.push({ path: childPath, name: child.name, kind: 'file', depth });
                }
            }
        };

        await visit(root, '', 0);
        return { rootName: path.basename(root), entries, truncated };
    }

    private async resolveWorkspaceFile(root: string, relativePath: unknown): Promise<string> {
        if (
            typeof relativePath !== 'string' ||
            relativePath.length === 0 ||
            relativePath.length > 1024 ||
            relativePath.includes('\\') ||
            relativePath.includes('\0') ||
            path.isAbsolute(relativePath) ||
            path.win32.isAbsolute(relativePath) ||
            /^[a-zA-Z]:/.test(relativePath)
        ) {
            throw new Error('Invalid project-relative file path.');
        }

        const segments = relativePath.split('/');
        if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
            throw new Error('Invalid project-relative file path.');
        }

        const target = path.resolve(root, ...segments);
        if (!this.isWithinRoot(root, target)) {
            throw new Error('File path is outside the selected project folder.');
        }

        const [realRoot, realTarget, stats] = await Promise.all([
            fs.realpath(root),
            fs.realpath(target),
            fs.lstat(target),
        ]);
        if (stats.isSymbolicLink() || !stats.isFile() || !this.isWithinRoot(realRoot, realTarget)) {
            throw new Error('Only regular files inside the selected project folder can be edited.');
        }
        return target;
    }

    private async readTextFile(target: string): Promise<Buffer> {
        const stats = await fs.stat(target);
        if (stats.size > MAX_FILE_BYTES) {
            throw new Error('Files larger than 1 MB cannot be opened in the workspace.');
        }

        const content = await fs.readFile(target);
        if (content.byteLength > MAX_FILE_BYTES) {
            throw new Error('Files larger than 1 MB cannot be opened in the workspace.');
        }
        if (content.includes(0) || !Buffer.from(content.toString('utf8'), 'utf8').equals(content)) {
            throw new Error('This file is not valid UTF-8 text and cannot be edited here.');
        }
        return content;
    }

    private isWithinRoot(root: string, candidate: string): boolean {
        const relative = path.relative(root, candidate);
        return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
    }
}
