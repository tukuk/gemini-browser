import { constants as fsConstants } from 'node:fs';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { dialog, ipcMain, type IpcMainInvokeEvent, type WebContents } from 'electron';

import type { WorkspaceFileEntry, WorkspaceInfo, WorkspaceTaskEvent } from '../../../shared/types/workspace';
import { IPC_CHANNELS } from '../../../shared/constants/ipc-channels';
import { BaseIpcHandler } from './BaseIpcHandler';

const MAX_FILE_BYTES = 1024 * 1024;
const MAX_WORKSPACE_ENTRIES = 4000;
const MAX_DIRECTORY_DEPTH = 8;
const MAX_PACKAGE_JSON_BYTES = 1024 * 1024;
const MAX_TASK_OUTPUT_CHARS = 16_384;
const WORKSPACE_SCRIPT_NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9:_./-]{0,99}$/;
const WORKSPACE_RUN_ID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const PREVIEW_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const SKIPPED_DIRECTORIES = new Set(['.git', 'node_modules', 'dist', 'build', 'coverage', '.next', '.cache', 'target']);

interface ActiveWorkspaceTask {
    runId: string;
    child: ChildProcess;
    sender: WebContents;
    kind: 'script' | 'terminal';
}

export class WorkspaceIpcHandler extends BaseIpcHandler {
    private readonly workspaceRoots = new Map<number, string>();
    private readonly sendersWithCleanup = new Set<number>();
    private readonly activeWorkspaceTasks = new Map<number, ActiveWorkspaceTask>();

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
        ipcMain.handle(IPC_CHANNELS.WORKSPACE_GET_SCRIPTS, (event) =>
            this.run('list workspace scripts', () => this.getWorkspaceScripts(event))
        );
        ipcMain.handle(IPC_CHANNELS.WORKSPACE_RUN_SCRIPT, (event, scriptName: unknown, runId: unknown) =>
            this.run('run workspace script', () => this.runWorkspaceScript(event, scriptName, runId))
        );
        ipcMain.handle(IPC_CHANNELS.WORKSPACE_OPEN_TERMINAL, (event, runId: unknown) =>
            this.run('open workspace terminal', () => this.openWorkspaceTerminal(event, runId))
        );
        ipcMain.handle(IPC_CHANNELS.WORKSPACE_WRITE_TERMINAL, (event, runId: unknown, input: unknown) =>
            this.run('write workspace terminal', async () => this.writeWorkspaceTerminal(event, runId, input))
        );
        ipcMain.handle(IPC_CHANNELS.WORKSPACE_TOGGLE_DEVTOOLS, (event) =>
            this.run('toggle workspace DevTools', async () => this.toggleWorkspaceDevTools(event))
        );
        ipcMain.handle(IPC_CHANNELS.WORKSPACE_STOP_SCRIPT, (event, runId: unknown) =>
            this.run('stop workspace script', async () => this.stopWorkspaceScript(event, runId))
        );
        ipcMain.handle(IPC_CHANNELS.WORKSPACE_PREPARE_PREVIEW, (event, url: unknown) =>
            this.run('prepare workspace preview', async () => this.prepareWorkspacePreview(event, url))
        );
    }

    unregister(): void {
        ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_OPEN);
        ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_GET);
        ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_READ_FILE);
        ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_SAVE_FILE);
        ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_CREATE_FILE);
        ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_GET_SCRIPTS);
        ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_RUN_SCRIPT);
        ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_OPEN_TERMINAL);
        ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_WRITE_TERMINAL);
        ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_TOGGLE_DEVTOOLS);
        ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_STOP_SCRIPT);
        ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_PREPARE_PREVIEW);
        for (const senderId of this.activeWorkspaceTasks.keys()) {
            this.stopWorkspaceTask(senderId);
        }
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

        this.stopWorkspaceTask(event.sender.id);
        this.workspaceRoots.set(event.sender.id, root);
        this.registerSenderCleanup(event.sender);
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

    private async getWorkspaceScripts(event: IpcMainInvokeEvent): Promise<string[]> {
        const root = this.getWorkspaceRoot(event);
        return this.readWorkspaceScripts(root);
    }

    private async readWorkspaceScripts(root: string): Promise<string[]> {
        const packagePath = path.join(root, 'package.json');
        let packageStats;
        try {
            packageStats = await fs.lstat(packagePath);
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
            throw error;
        }

        if (!packageStats.isFile() || packageStats.isSymbolicLink()) return [];
        if (packageStats.size > MAX_PACKAGE_JSON_BYTES) {
            throw new Error('The project package.json is larger than 1 MB.');
        }

        let manifest: unknown;
        try {
            manifest = JSON.parse(await fs.readFile(packagePath, 'utf8')) as unknown;
        } catch {
            throw new Error('The project package.json is not valid JSON.');
        }

        if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return [];
        const scripts = (manifest as Record<string, unknown>).scripts;
        if (!scripts || typeof scripts !== 'object' || Array.isArray(scripts)) return [];

        return Object.entries(scripts)
            .filter(([name, value]) => WORKSPACE_SCRIPT_NAME_PATTERN.test(name) && typeof value === 'string')
            .map(([name]) => name)
            .sort((left, right) => left.localeCompare(right));
    }

    private async runWorkspaceScript(event: IpcMainInvokeEvent, scriptName: unknown, runId: unknown): Promise<void> {
        const root = this.getWorkspaceRoot(event);
        if (
            typeof scriptName !== 'string' ||
            !WORKSPACE_SCRIPT_NAME_PATTERN.test(scriptName) ||
            typeof runId !== 'string' ||
            !WORKSPACE_RUN_ID_PATTERN.test(runId)
        ) {
            throw new Error('Choose a valid project script to run.');
        }
        if (this.activeWorkspaceTasks.has(event.sender.id)) {
            throw new Error('Stop the running project script before starting another one.');
        }

        const scripts = await this.readWorkspaceScripts(root);
        if (!scripts.includes(scriptName)) {
            throw new Error('That script is not listed in the selected project package.json.');
        }

        const isWindows = process.platform === 'win32';
        const command = isWindows ? process.env.ComSpec || 'cmd.exe' : 'npm';
        const args = isWindows ? ['/d', '/s', '/c', `npm.cmd run ${scriptName}`] : ['run', scriptName];
        const child = spawn(command, args, {
            cwd: root,
            detached: !isWindows,
            stdio: ['ignore', 'pipe', 'pipe'],
            windowsHide: true,
        });
        this.registerWorkspaceTask(event, runId, child, 'script');
    }

    private async openWorkspaceTerminal(event: IpcMainInvokeEvent, runId: unknown): Promise<void> {
        const root = this.getWorkspaceRoot(event);
        if (typeof runId !== 'string' || !WORKSPACE_RUN_ID_PATTERN.test(runId)) {
            throw new Error('Invalid project terminal run id.');
        }
        if (this.activeWorkspaceTasks.has(event.sender.id)) {
            throw new Error('Stop the running project task before opening a terminal.');
        }

        const isWindows = process.platform === 'win32';
        const command = isWindows ? process.env.ComSpec || 'cmd.exe' : process.env.SHELL || '/bin/sh';
        const args = isWindows ? ['/Q'] : [];
        const child = spawn(command, args, {
            cwd: root,
            detached: !isWindows,
            env: { ...process.env, TERM: 'dumb', PS1: 'ruang$ ' },
            stdio: ['pipe', 'pipe', 'pipe'],
            windowsHide: true,
        });
        this.registerWorkspaceTask(event, runId, child, 'terminal');
    }

    private async writeWorkspaceTerminal(event: IpcMainInvokeEvent, runId: unknown, input: unknown): Promise<void> {
        this.getWorkspaceRoot(event);
        if (
            typeof runId !== 'string' ||
            !WORKSPACE_RUN_ID_PATTERN.test(runId) ||
            typeof input !== 'string' ||
            Buffer.byteLength(input, 'utf8') > 8192 ||
            input.includes('\0') ||
            input.includes('\n') ||
            input.includes('\r')
        ) {
            throw new Error('Terminal input must be a single line of text no larger than 8 KB.');
        }

        const task = this.activeWorkspaceTasks.get(event.sender.id);
        if (
            !task ||
            task.kind !== 'terminal' ||
            task.runId !== runId ||
            !task.child.stdin ||
            task.child.stdin.destroyed
        ) {
            throw new Error('No matching project terminal session is running.');
        }
        task.child.stdin.write(`${input}\n`);
    }

    private async toggleWorkspaceDevTools(event: IpcMainInvokeEvent): Promise<void> {
        this.getWorkspaceRoot(event);
        event.sender.toggleDevTools();
    }

    private registerWorkspaceTask(
        event: IpcMainInvokeEvent,
        runId: string,
        child: ChildProcess,
        kind: ActiveWorkspaceTask['kind']
    ): void {
        const task: ActiveWorkspaceTask = { runId, child, sender: event.sender, kind };
        this.activeWorkspaceTasks.set(event.sender.id, task);

        child.stdout?.on('data', (chunk: Buffer | string) => this.sendWorkspaceTaskOutput(task, 'stdout', chunk));
        child.stderr?.on('data', (chunk: Buffer | string) => this.sendWorkspaceTaskOutput(task, 'stderr', chunk));
        child.once('error', (error) => {
            this.sendWorkspaceTaskEvent(task, { runId, type: 'error', text: error.message });
            this.clearWorkspaceTask(event.sender.id, task);
        });
        child.once('close', (exitCode, signal) => {
            this.sendWorkspaceTaskEvent(task, { runId, type: 'exit', exitCode, signal });
            this.clearWorkspaceTask(event.sender.id, task);
        });
    }

    private async stopWorkspaceScript(event: IpcMainInvokeEvent, runId: unknown): Promise<boolean> {
        this.getWorkspaceRoot(event);
        if (typeof runId !== 'string' || !WORKSPACE_RUN_ID_PATTERN.test(runId)) {
            throw new Error('Invalid project script run id.');
        }

        const task = this.activeWorkspaceTasks.get(event.sender.id);
        if (!task || task.runId !== runId) return false;
        this.stopWorkspaceTask(event.sender.id);
        return true;
    }

    private async prepareWorkspacePreview(event: IpcMainInvokeEvent, rawUrl: unknown): Promise<string> {
        this.getWorkspaceRoot(event);
        if (typeof rawUrl !== 'string' || rawUrl.length > 2048 || rawUrl.trim() !== rawUrl) {
            throw new Error('Enter a valid local preview URL.');
        }

        let url: URL;
        try {
            url = new URL(rawUrl);
        } catch {
            throw new Error('Enter a valid local preview URL.');
        }

        const port = url.port ? Number(url.port) : 80;
        if (
            url.protocol !== 'http:' ||
            !PREVIEW_HOSTS.has(url.hostname.toLowerCase()) ||
            url.username ||
            url.password ||
            !Number.isInteger(port) ||
            port < 1 ||
            port > 65535
        ) {
            throw new Error('Preview is limited to HTTP servers on localhost or a loopback IP address.');
        }
        return url.toString();
    }

    private sendWorkspaceTaskOutput(
        task: ActiveWorkspaceTask,
        stream: 'stdout' | 'stderr',
        chunk: Buffer | string
    ): void {
        const text = (Buffer.isBuffer(chunk) ? chunk.toString('utf8') : chunk).slice(0, MAX_TASK_OUTPUT_CHARS);
        if (text) this.sendWorkspaceTaskEvent(task, { runId: task.runId, type: 'output', stream, text });
    }

    private sendWorkspaceTaskEvent(task: ActiveWorkspaceTask, payload: WorkspaceTaskEvent): void {
        if (task.sender.isDestroyed()) return;
        try {
            task.sender.send(IPC_CHANNELS.WORKSPACE_TASK_EVENT, payload);
        } catch (error) {
            this.handleError('send workspace task event', error, { runId: task.runId });
        }
    }

    private clearWorkspaceTask(senderId: number, task: ActiveWorkspaceTask): void {
        if (this.activeWorkspaceTasks.get(senderId) === task) {
            this.activeWorkspaceTasks.delete(senderId);
        }
    }

    private stopWorkspaceTask(senderId: number): void {
        const task = this.activeWorkspaceTasks.get(senderId);
        if (!task) return;
        this.activeWorkspaceTasks.delete(senderId);

        const pid = task.child.pid;
        if (process.platform === 'win32') {
            if (pid) {
                execFile('taskkill', ['/pid', String(pid), '/T', '/F'], (error) => {
                    if (error) task.child.kill('SIGTERM');
                });
            } else {
                task.child.kill('SIGTERM');
            }
            return;
        }

        if (pid) {
            try {
                process.kill(-pid, 'SIGTERM');
                return;
            } catch {
                // Fall back to stopping the direct child if the process group has already exited.
            }
        }
        task.child.kill('SIGTERM');
    }

    private registerSenderCleanup(sender: WebContents): void {
        if (this.sendersWithCleanup.has(sender.id)) return;
        this.sendersWithCleanup.add(sender.id);
        sender.once('destroyed', () => {
            this.stopWorkspaceTask(sender.id);
            this.workspaceRoots.delete(sender.id);
            this.sendersWithCleanup.delete(sender.id);
        });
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
