/* @vitest-environment jsdom */

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { WorkspaceInfo, WorkspaceTaskEvent } from '../../../../../src/shared/types/workspace';
import { Workspace } from '../../../../../src/renderer/components/workspace/Workspace';
import { setupMockElectronAPI } from '../../../../helpers/mocks';

const project: WorkspaceInfo = {
    rootName: 'sample-project',
    entries: [
        { path: 'src', name: 'src', kind: 'directory', depth: 0 },
        { path: 'src/index.ts', name: 'index.ts', kind: 'file', depth: 1 },
        { path: 'README.md', name: 'README.md', kind: 'file', depth: 0 },
    ],
    truncated: false,
};

function changeEditorText(value: string) {
    const editor = screen.getByRole('textbox', { name: 'Code editor' });
    const line = editor.querySelector('.cm-line');
    if (!line) throw new Error('The active code editor line was not found.');

    line.textContent = value;
    fireEvent.input(editor, { inputType: 'insertText', data: value });
    return editor;
}

async function clickEnabledFile(name: string) {
    const file = await screen.findByRole('treeitem', { name });
    await waitFor(() => expect(file).toBeEnabled());
    fireEvent.click(file);
    await waitFor(() => {
        expect(screen.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('textbox', { name: 'Code editor' })).toBeInTheDocument();
    });
}

describe('Workspace', () => {
    afterEach(() => {
        cleanup();
        vi.restoreAllMocks();
    });

    it('opens a project, edits a file, and saves it', async () => {
        const api = setupMockElectronAPI({
            openWorkspace: vi.fn().mockResolvedValue(project),
            readWorkspaceFile: vi.fn().mockResolvedValue('const answer = 42;'),
        });
        render(<Workspace />);

        fireEvent.click(screen.getByRole('button', { name: 'Choose project' }));
        await clickEnabledFile('index.ts');

        const editor = await screen.findByRole('textbox', { name: 'Code editor' });
        expect(editor).toHaveTextContent('const answer = 42;');
        changeEditorText('const answer = 100;');
        expect(await screen.findByText('Unsaved changes')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        await waitFor(() => {
            expect(api.saveWorkspaceFile).toHaveBeenCalledWith('src/index.ts', 'const answer = 100;');
        });
        expect(screen.getByText('Saved')).toBeInTheDocument();
    });

    it('keeps multiple project files open in separate tabs', async () => {
        const api = setupMockElectronAPI({
            openWorkspace: vi.fn().mockResolvedValue(project),
            readWorkspaceFile: vi.fn().mockImplementation((path: string) => Promise.resolve(path)),
        });
        render(<Workspace />);

        fireEvent.click(screen.getByRole('button', { name: 'Choose project' }));
        await clickEnabledFile('index.ts');
        expect(await screen.findByRole('tab', { name: 'index.ts' })).toHaveAttribute('aria-selected', 'true');

        await clickEnabledFile('README.md');

        await waitFor(() =>
            expect(screen.getByRole('tab', { name: 'README.md' })).toHaveAttribute('aria-selected', 'true')
        );
        expect(screen.getByRole('tab', { name: 'index.ts' })).toHaveAttribute('aria-selected', 'false');
        expect(api.readWorkspaceFile).toHaveBeenNthCalledWith(2, 'README.md');
    });

    it('filters project files and collapses directories in the explorer', async () => {
        setupMockElectronAPI({ openWorkspace: vi.fn().mockResolvedValue(project) });
        render(<Workspace />);

        fireEvent.click(screen.getByRole('button', { name: 'Choose project' }));

        const sourceDirectory = await screen.findByRole('treeitem', { name: 'src' });
        expect(sourceDirectory).toHaveAttribute('aria-expanded', 'true');
        fireEvent.click(sourceDirectory);
        expect(sourceDirectory).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByRole('treeitem', { name: 'index.ts' })).not.toBeInTheDocument();

        fireEvent.click(sourceDirectory);
        expect(await screen.findByRole('treeitem', { name: 'index.ts' })).toBeInTheDocument();

        fireEvent.change(screen.getByRole('searchbox', { name: 'Filter files' }), {
            target: { value: 'readme' },
        });
        expect(screen.getByRole('treeitem', { name: 'README.md' })).toBeInTheDocument();
        expect(screen.queryByRole('treeitem', { name: 'index.ts' })).not.toBeInTheDocument();
    });

    it('runs a selected project script, streams output, and stops the active task', async () => {
        let emitTaskEvent: ((event: WorkspaceTaskEvent) => void) | null = null;
        const api = setupMockElectronAPI({
            openWorkspace: vi.fn().mockResolvedValue(project),
            getWorkspaceScripts: vi.fn().mockResolvedValue(['build', 'dev']),
            onWorkspaceTaskEvent: vi.fn((callback) => {
                emitTaskEvent = callback;
                return vi.fn();
            }),
        });
        render(<Workspace />);

        fireEvent.click(screen.getByRole('button', { name: 'Choose project' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Tools' }));
        await screen.findByRole('option', { name: 'dev' });
        fireEvent.change(screen.getByRole('combobox', { name: 'Project script' }), { target: { value: 'dev' } });
        fireEvent.click(screen.getByRole('button', { name: 'Run' }));

        await waitFor(() => expect(api.runWorkspaceScript).toHaveBeenCalledWith('dev', expect.any(String)));
        const runId = (api.runWorkspaceScript as ReturnType<typeof vi.fn>).mock.calls[0][1] as string;
        act(() => emitTaskEvent?.({ runId, type: 'output', stream: 'stdout', text: 'server ready' }));
        expect(await screen.findByText('server ready')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
        await waitFor(() => expect(api.stopWorkspaceScript).toHaveBeenCalledWith(runId));
    });

    it('starts a terminal in the project workspace and sends one command at a time', async () => {
        const api = setupMockElectronAPI({ openWorkspace: vi.fn().mockResolvedValue(project) });
        render(<Workspace />);

        fireEvent.click(screen.getByRole('button', { name: 'Choose project' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Tools' }));
        fireEvent.click(screen.getByRole('button', { name: 'Terminal' }));
        fireEvent.change(screen.getByRole('textbox', { name: 'Terminal command' }), { target: { value: 'pwd' } });
        fireEvent.click(screen.getByRole('button', { name: 'Send' }));

        await waitFor(() => expect(api.openWorkspaceTerminal).toHaveBeenCalledWith(expect.any(String)));
        const runId = (api.openWorkspaceTerminal as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
        await waitFor(() => expect(api.writeWorkspaceTerminal).toHaveBeenCalledWith(runId, 'pwd'));
        expect(screen.getByRole('log', { name: 'Terminal output' })).toHaveTextContent('sample-project$ pwd');
    });

    it('shows a sandboxed preview only after the main process accepts its loopback URL', async () => {
        const api = setupMockElectronAPI({
            openWorkspace: vi.fn().mockResolvedValue(project),
            prepareWorkspacePreview: vi.fn().mockImplementation((url: string) => {
                if (!url.startsWith('http://localhost:')) {
                    return Promise.reject(new Error('Preview is limited to loopback addresses.'));
                }
                return Promise.resolve(url);
            }),
        });
        render(<Workspace />);

        fireEvent.click(screen.getByRole('button', { name: 'Choose project' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Tools' }));
        fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
        fireEvent.click(screen.getByRole('button', { name: 'Open preview' }));

        const preview = await screen.findByTitle('sample-project local preview');
        expect(api.prepareWorkspacePreview).toHaveBeenCalledWith('http://localhost:5173');
        expect(preview).toHaveAttribute('sandbox', 'allow-forms allow-scripts');
        expect(preview).toHaveAttribute('src', 'http://localhost:5173');

        fireEvent.click(screen.getByRole('button', { name: 'Debug preview' }));
        await waitFor(() => expect(api.toggleWorkspaceDevTools).toHaveBeenCalledOnce());
    });

    it('keeps unsaved edits when switching between open file tabs', async () => {
        setupMockElectronAPI({
            openWorkspace: vi.fn().mockResolvedValue(project),
            readWorkspaceFile: vi.fn().mockImplementation((path: string) => Promise.resolve(path)),
        });
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
        render(<Workspace />);

        fireEvent.click(screen.getByRole('button', { name: 'Choose project' }));
        await clickEnabledFile('index.ts');
        changeEditorText('unsaved draft');
        expect(await screen.findByText('Unsaved changes')).toBeInTheDocument();

        await clickEnabledFile('README.md');
        await waitFor(() =>
            expect(screen.getByRole('tab', { name: 'README.md' })).toHaveAttribute('aria-selected', 'true')
        );
        fireEvent.click(screen.getByRole('tab', { name: 'index.ts, unsaved changes' }));
        await waitFor(() =>
            expect(screen.getByRole('tab', { name: 'index.ts, unsaved changes' })).toHaveAttribute(
                'aria-selected',
                'true'
            )
        );

        expect(confirm).not.toHaveBeenCalled();
        expect(screen.getByRole('textbox', { name: 'Code editor' })).toHaveTextContent('unsaved draft');
    });

    it('does not replace a project opened while initial workspace lookup is pending', async () => {
        let resolveInitialWorkspace!: (info: WorkspaceInfo | null) => void;
        const initialWorkspace = new Promise<WorkspaceInfo | null>((resolve) => {
            resolveInitialWorkspace = resolve;
        });
        setupMockElectronAPI({
            getWorkspace: vi.fn().mockReturnValue(initialWorkspace),
            openWorkspace: vi.fn().mockResolvedValue(project),
        });
        render(<Workspace />);

        fireEvent.click(screen.getByRole('button', { name: 'Choose project' }));
        await screen.findByRole('treeitem', { name: 'index.ts' });
        resolveInitialWorkspace(null);

        expect(await screen.findByText('sample-project')).toBeInTheDocument();
        expect(screen.getByRole('treeitem', { name: 'index.ts' })).toBeInTheDocument();
    });

    it('creates a new file in the selected project', async () => {
        const api = setupMockElectronAPI({
            openWorkspace: vi.fn().mockResolvedValue(project),
            getWorkspace: vi.fn().mockResolvedValue(project),
            createWorkspaceFile: vi.fn().mockResolvedValue('notes.md'),
        });
        render(<Workspace />);

        fireEvent.click(screen.getByRole('button', { name: 'Choose project' }));
        fireEvent.click(await screen.findByRole('button', { name: 'New file' }));
        fireEvent.change(screen.getByRole('textbox', { name: 'New file name' }), {
            target: { value: 'notes.md' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Create' }));

        await waitFor(() => {
            expect(api.createWorkspaceFile).toHaveBeenCalledWith('notes.md');
            expect(screen.getByRole('textbox', { name: 'Code editor' })).toBeInTheDocument();
        });
        expect(api.readWorkspaceFile).toHaveBeenCalledWith('notes.md');
    });

    it('keeps an unsaved file open when the user declines to close its tab', async () => {
        const api = setupMockElectronAPI({
            openWorkspace: vi.fn().mockResolvedValue(project),
            readWorkspaceFile: vi.fn().mockResolvedValue('initial content'),
        });
        vi.spyOn(window, 'confirm').mockReturnValue(false);
        render(<Workspace />);

        fireEvent.click(screen.getByRole('button', { name: 'Choose project' }));
        await clickEnabledFile('index.ts');
        const editor = await screen.findByRole('textbox', { name: 'Code editor' });
        changeEditorText('changed content');
        await screen.findByText('Unsaved changes');
        fireEvent.click(screen.getByRole('button', { name: 'Close index.ts' }));

        expect(window.confirm).toHaveBeenCalledWith('Discard unsaved changes?');
        expect(api.readWorkspaceFile).toHaveBeenCalledTimes(1);
        expect(editor).toHaveTextContent('changed content');
    });

    it('shows filesystem errors without losing the workspace view', async () => {
        setupMockElectronAPI({
            openWorkspace: vi.fn().mockRejectedValue(new Error('Permission denied')),
        });
        render(<Workspace />);

        fireEvent.click(screen.getByRole('button', { name: 'Choose project' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('Permission denied');
    });
});
