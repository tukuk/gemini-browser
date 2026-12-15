import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

import type { WorkspaceFileEntry, WorkspaceInfo } from '../../../shared/types/workspace';
import { createRendererLogger } from '../../utils/logger';
import { CodeEditor } from './CodeEditor';
import { getCodeLanguage } from './language';
import './workspace.css';

const logger = createRendererLogger('[Workspace]');

interface WorkspaceTab {
    entry: WorkspaceFileEntry;
    content: string;
    savedContent: string;
}

function getWorkspaceApi() {
    const api = window.electronAPI;
    if (!api) {
        throw new Error('The coding workspace is available only in the desktop app.');
    }
    return api;
}

export function Workspace() {
    const [workspace, setWorkspace] = useState<WorkspaceInfo | null>(null);
    const [activeFile, setActiveFile] = useState<string | null>(null);
    const [openTabs, setOpenTabs] = useState<WorkspaceTab[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [isCreatingFile, setIsCreatingFile] = useState(false);
    const [newFileName, setNewFileName] = useState('');
    const hasUserSelectedWorkspaceRef = useRef(false);
    const activeTab = openTabs.find((tab) => tab.entry.path === activeFile) ?? null;
    const isDirty = activeTab !== null && activeTab.content !== activeTab.savedContent;
    const hasUnsavedChanges = openTabs.some((tab) => tab.content !== tab.savedContent);

    const refreshWorkspace = useCallback(async () => {
        const info = await getWorkspaceApi().getWorkspace();
        setWorkspace(info);
        return info;
    }, []);

    useEffect(() => {
        let isMounted = true;
        Promise.resolve()
            .then(() => getWorkspaceApi().getWorkspace())
            .then((info) => {
                if (isMounted && !hasUserSelectedWorkspaceRef.current) {
                    setWorkspace(info);
                }
            })
            .catch((cause: unknown) => {
                if (isMounted) {
                    logger.error('Failed to restore workspace:', cause);
                    setError(cause instanceof Error ? cause.message : 'Could not load the workspace.');
                }
            });

        return () => {
            isMounted = false;
        };
    }, []);

    const canDiscardChanges = useCallback(() => {
        return !hasUnsavedChanges || window.confirm('Discard unsaved changes?');
    }, [hasUnsavedChanges]);

    const handleOpenWorkspace = async () => {
        if (!canDiscardChanges()) return;

        hasUserSelectedWorkspaceRef.current = true;
        setError(null);
        setIsLoading(true);
        try {
            const info = await getWorkspaceApi().openWorkspace();
            if (info) {
                setWorkspace(info);
                setActiveFile(null);
                setOpenTabs([]);
            }
        } catch (cause) {
            logger.error('Failed to open project folder:', cause);
            setError(cause instanceof Error ? cause.message : 'Could not open the project folder.');
        } finally {
            setIsLoading(false);
        }
    };

    const handleSelectFile = async (entry: WorkspaceFileEntry) => {
        if (entry.kind !== 'file' || entry.path === activeFile) return;

        if (openTabs.some((tab) => tab.entry.path === entry.path)) {
            setActiveFile(entry.path);
            return;
        }

        setError(null);
        setIsLoading(true);
        try {
            const content = await getWorkspaceApi().readWorkspaceFile(entry.path);
            setOpenTabs((tabs) =>
                tabs.some((tab) => tab.entry.path === entry.path) ? tabs : [...tabs, { entry, content, savedContent: content }],
            );
            setActiveFile(entry.path);
        } catch (cause) {
            logger.error('Failed to open project file:', { path: entry.path, error: cause });
            setError(cause instanceof Error ? cause.message : `Could not open ${entry.name}.`);
        } finally {
            setIsLoading(false);
        }
    };

    const handleSave = async () => {
        if (!activeTab || !isDirty) return;

        const path = activeTab.entry.path;
        const content = activeTab.content;
        setError(null);
        setIsLoading(true);
        try {
            await getWorkspaceApi().saveWorkspaceFile(path, content);
            setOpenTabs((tabs) =>
                tabs.map((tab) => (tab.entry.path === path ? { ...tab, savedContent: content } : tab)),
            );
        } catch (cause) {
            logger.error('Failed to save project file:', { path, error: cause });
            setError(cause instanceof Error ? cause.message : 'Could not save this file.');
        } finally {
            setIsLoading(false);
        }
    };

    const handleCreateFile = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const name = newFileName.trim();
        if (!name) return;

        setError(null);
        setIsLoading(true);
        try {
            const relativePath = await getWorkspaceApi().createWorkspaceFile(name);
            const info = await refreshWorkspace();
            const content = await getWorkspaceApi().readWorkspaceFile(relativePath);
            const entry =
                info?.entries.find((candidate) => candidate.path === relativePath) ??
                ({
                    path: relativePath,
                    name: relativePath.split('/').pop() ?? relativePath,
                    kind: 'file',
                    depth: relativePath.split('/').length - 1,
                } satisfies WorkspaceFileEntry);
            setWorkspace(info);
            setOpenTabs((tabs) => [...tabs, { entry, content, savedContent: content }]);
            setActiveFile(relativePath);
            setNewFileName('');
            setIsCreatingFile(false);
        } catch (cause) {
            logger.error('Failed to create project file:', cause);
            setError(cause instanceof Error ? cause.message : 'Could not create this file.');
        } finally {
            setIsLoading(false);
        }
    };

    const handleUpdateTab = (path: string, content: string) => {
        setOpenTabs((tabs) => tabs.map((tab) => (tab.entry.path === path ? { ...tab, content } : tab)));
    };

    const handleCloseTab = (tabToClose: WorkspaceTab) => {
        if (tabToClose.content !== tabToClose.savedContent && !window.confirm('Discard unsaved changes?')) return;

        const closingIndex = openTabs.findIndex((tab) => tab.entry.path === tabToClose.entry.path);
        const remainingTabs = openTabs.filter((tab) => tab.entry.path !== tabToClose.entry.path);
        setOpenTabs(remainingTabs);

        if (activeFile === tabToClose.entry.path) {
            const nextTab = remainingTabs[Math.min(closingIndex, remainingTabs.length - 1)];
            setActiveFile(nextTab?.entry.path ?? null);
        }
    };

    const lineCount = activeTab ? activeTab.content.split('\n').length : 0;
    const language = activeTab ? getCodeLanguage(activeTab.entry.path).label : null;

    return (
        <section className="workspace" aria-label="Coding workspace" data-testid="coding-workspace">
            <header className="workspace__toolbar">
                <div className="workspace__project-name" title={workspace?.rootName ?? 'No project open'}>
                    <span aria-hidden="true">⌂</span>
                    <strong>{workspace?.rootName ?? 'No project open'}</strong>
                </div>
                {activeTab && <span className="workspace__active-file">{activeTab.entry.path}</span>}
                <div className="workspace__actions">
                    {workspace && (
                        <button
                            type="button"
                            className="workspace__button workspace__button--secondary"
                            onClick={() => setIsCreatingFile((value) => !value)}
                            disabled={isLoading}
                        >
                            New file
                        </button>
                    )}
                    <button
                        type="button"
                        className="workspace__button workspace__button--secondary"
                        onClick={handleOpenWorkspace}
                        disabled={isLoading}
                    >
                        {workspace ? 'Open folder' : 'Choose project'}
                    </button>
                    <button
                        type="button"
                        className="workspace__button workspace__button--save"
                        onClick={handleSave}
                        disabled={!isDirty || isLoading}
                        aria-keyshortcuts="Control+S Meta+S"
                    >
                        Save
                    </button>
                </div>
            </header>

            {error && (
                <div className="workspace__error" role="alert">
                    {error}
                    <button type="button" onClick={() => setError(null)} aria-label="Dismiss error">
                        ×
                    </button>
                </div>
            )}

            <div className="workspace__body">
                {workspace ? (
                    <aside className="workspace__sidebar" aria-label="Project files">
                        {isCreatingFile && (
                            <form className="workspace__new-file" onSubmit={handleCreateFile}>
                                <input
                                    aria-label="New file name"
                                    autoFocus
                                    value={newFileName}
                                    onChange={(event) => setNewFileName(event.target.value)}
                                    placeholder="example.ts"
                                    maxLength={120}
                                    required
                                />
                                <button type="submit" disabled={isLoading}>
                                    Create
                                </button>
                            </form>
                        )}
                        <div className="workspace__file-list" role="tree" aria-label="Files">
                            {workspace.entries.map((entry) =>
                                entry.kind === 'directory' ? (
                                    <div
                                        className="workspace__directory"
                                        key={entry.path}
                                        style={{ paddingInlineStart: `${12 + entry.depth * 14}px` }}
                                        aria-hidden="true"
                                    >
                                        <span>▸</span>
                                        {entry.name}
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        className={`workspace__file${activeFile === entry.path ? ' workspace__file--active' : ''}`}
                                        key={entry.path}
                                        style={{ paddingInlineStart: `${12 + entry.depth * 14}px` }}
                                        role="treeitem"
                                        aria-level={entry.depth + 1}
                                        aria-selected={activeFile === entry.path}
                                        onClick={() => void handleSelectFile(entry)}
                                        disabled={isLoading}
                                    >
                                        <span aria-hidden="true">{activeFile === entry.path ? '●' : '·'}</span>
                                        <span>{entry.name}</span>
                                    </button>
                                )
                            )}
                            {workspace.entries.length === 0 && (
                                <p className="workspace__empty-files">This project does not contain any files yet.</p>
                            )}
                            {workspace.truncated && (
                                <p className="workspace__list-note">
                                    File list limited to keep large projects responsive.
                                </p>
                            )}
                        </div>
                    </aside>
                ) : null}

                <div className="workspace__editor-area">
                    {openTabs.length > 0 ? (
                        <div className="workspace__editor">
                            <div className="workspace__tabs" role="tablist" aria-label="Open files">
                                {openTabs.map((tab) => {
                                    const tabIsDirty = tab.content !== tab.savedContent;

                                    return (
                                        <button
                                            type="button"
                                            className={`workspace__tab${activeFile === tab.entry.path ? ' workspace__tab--active' : ''}`}
                                            key={tab.entry.path}
                                            role="tab"
                                            aria-selected={activeFile === tab.entry.path}
                                            aria-label={`${tab.entry.name}${tabIsDirty ? ', unsaved changes' : ''}`}
                                            title={tab.entry.path}
                                            onClick={() => setActiveFile(tab.entry.path)}
                                        >
                                            <span>{tab.entry.name}</span>
                                            {tabIsDirty && <span className="workspace__tab-dirty" aria-hidden="true">●</span>}
                                        </button>
                                    );
                                })}
                                {activeTab && (
                                    <button
                                        type="button"
                                        className="workspace__tab-close"
                                        aria-label={`Close ${activeTab.entry.name}`}
                                        title={`Close ${activeTab.entry.name}`}
                                        onClick={() => handleCloseTab(activeTab)}
                                    >
                                        ×
                                    </button>
                                )}
                            </div>
                            <div className="workspace__editors">
                                {openTabs.map((tab) => (
                                    <div
                                        className="workspace__editor-pane"
                                        key={tab.entry.path}
                                        hidden={activeFile !== tab.entry.path}
                                    >
                                        <CodeEditor
                                            filePath={tab.entry.path}
                                            value={tab.content}
                                            onChange={(content) => handleUpdateTab(tab.entry.path, content)}
                                            onSave={() => void handleSave()}
                                        />
                                    </div>
                                ))}
                            </div>
                            {isLoading && <div className="workspace__loading">Working…</div>}
                        </div>
                    ) : (
                        <div className="workspace__welcome">
                            {workspace ? (
                                <>
                                    <h1>Project workspace</h1>
                                    <p>Select a file to edit, or create a new file in the project root.</p>
                                </>
                            ) : (
                                <>
                                    <h1>Code in Gemini Desktop</h1>
                                    <p>Choose a local project folder to browse and edit its text files.</p>
                                    <button
                                        type="button"
                                        className="workspace__button workspace__button--save"
                                        onClick={handleOpenWorkspace}
                                        disabled={isLoading}
                                    >
                                        Choose project folder
                                    </button>
                                </>
                            )}
                        </div>
                    )}
                </div>
            </div>

            <footer className="workspace__statusbar">
                <span>{activeTab ? (isDirty ? 'Unsaved changes' : 'Saved') : 'Ready'}</span>
                <span>{activeTab ? `${language} · ${lineCount} lines` : 'Text files up to 1 MB'}</span>
            </footer>
        </section>
    );
}
