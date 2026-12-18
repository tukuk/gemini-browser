import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

import type { WorkspaceFileEntry, WorkspaceInfo } from '../../../shared/types/workspace';
import type { InstalledPlugin } from '../../../shared/types/plugin';
import { createRendererLogger } from '../../utils/logger';
import { CodeEditor } from './CodeEditor';
import { IdeAiPanel } from './IdeAiPanel';
import { getCodeLanguage } from './language';
import { PluginManagerPanel } from './PluginManagerPanel';
import { WorkspaceToolsPanel } from './WorkspaceToolsPanel';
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
        throw new Error('The coding workspace is available only in the browser app.');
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
    const [fileSearch, setFileSearch] = useState('');
    const [collapsedDirectories, setCollapsedDirectories] = useState<Set<string>>(() => new Set());
    const [showTools, setShowTools] = useState(false);
    const [showPlugins, setShowPlugins] = useState(false);
    const [showAiStudio, setShowAiStudio] = useState(false);
    const [plugins, setPlugins] = useState<InstalledPlugin[]>([]);
    const [activeThemeId, setActiveThemeId] = useState<string>('theme.default');
    const [workspaceSession, setWorkspaceSession] = useState(0);
    const hasUserSelectedWorkspaceRef = useRef(false);
    const activeTab = openTabs.find((tab) => tab.entry.path === activeFile) ?? null;
    const isDirty = activeTab !== null && activeTab.content !== activeTab.savedContent;
    const hasUnsavedChanges = openTabs.some((tab) => tab.content !== tab.savedContent);
    const workspaceEntries = workspace?.entries ?? [];
    const searchQuery = fileSearch.trim().toLocaleLowerCase();
    const matchesSearch = (entry: WorkspaceFileEntry) =>
        entry.name.toLocaleLowerCase().includes(searchQuery) || entry.path.toLocaleLowerCase().includes(searchQuery);
    const matchingFiles = new Set<string>();
    const matchingDirectories = new Set<string>();
    if (searchQuery) {
        for (const entry of workspaceEntries) {
            if (entry.kind !== 'file' || !matchesSearch(entry)) continue;

            matchingFiles.add(entry.path);
            let parentPath = entry.path;
            while (parentPath.includes('/')) {
                parentPath = parentPath.slice(0, parentPath.lastIndexOf('/'));
                matchingDirectories.add(parentPath);
            }
        }
    }
    const visibleEntries = workspaceEntries.filter((entry) => {
        if (
            searchQuery &&
            !(entry.kind === 'file' ? matchingFiles.has(entry.path) : matchingDirectories.has(entry.path))
        ) {
            return false;
        }

        let parentPath = entry.path;
        while (parentPath.includes('/')) {
            parentPath = parentPath.slice(0, parentPath.lastIndexOf('/'));
            if (collapsedDirectories.has(parentPath)) return false;
        }
        return true;
    });

    const refreshWorkspace = useCallback(async () => {
        const info = await getWorkspaceApi().getWorkspace();
        setWorkspace(info);
        return info;
    }, []);

    const refreshPlugins = useCallback(async () => {
        const api = window.electronAPI;
        if (!api?.listPlugins) return;
        try {
            const list = await api.listPlugins();
            setPlugins(list);
        } catch (cause) {
            logger.error('Failed to load plugins:', cause);
        }
    }, []);

    useEffect(() => {
        void refreshPlugins();
    }, [refreshPlugins]);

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
                setWorkspaceSession((session) => session + 1);
                setActiveFile(null);
                setOpenTabs([]);
                setCollapsedDirectories(new Set());
                setFileSearch('');
                setShowTools(false);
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
                tabs.some((tab) => tab.entry.path === entry.path)
                    ? tabs
                    : [...tabs, { entry, content, savedContent: content }]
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
                tabs.map((tab) => (tab.entry.path === path ? { ...tab, savedContent: content } : tab))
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
            setFileSearch('');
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

    const enabledPlugins = plugins.filter((p) => p.enabled);
    const pluginSnippets = enabledPlugins.flatMap((p) => p.manifest.contributes?.snippets ?? []);
    const pluginThemes = enabledPlugins.flatMap((p) => p.manifest.contributes?.themes ?? []);
    const pluginAiTools = enabledPlugins.flatMap((p) => p.manifest.contributes?.aiTools ?? []);
    const pluginToolbarActions = enabledPlugins.flatMap((p) => p.manifest.contributes?.toolbarActions ?? []);
    const activeTheme = pluginThemes.find((t) => t.id === activeThemeId);

    const updateActiveTabContent = (nextContent: string) => {
        if (!activeTab) return;
        setOpenTabs((tabs) =>
            tabs.map((tab) => (tab.entry.path === activeTab.entry.path ? { ...tab, content: nextContent } : tab))
        );
    };

    const handleFormatDocument = () => {
        if (!activeTab) return;
        const ext = activeTab.entry.path.split('.').pop()?.toLowerCase();
        if (ext === 'json') {
            try {
                const formatted = JSON.stringify(JSON.parse(activeTab.content), null, 2) + '\n';
                updateActiveTabContent(formatted);
                return;
            } catch {
                // Fall back to whitespace cleanup
            }
        }
        const cleaned = activeTab.content
            .split('\n')
            .map((line) => line.replace(/\s+$/, ''))
            .join('\n');
        updateActiveTabContent(cleaned);
    };

    const handleInsertSnippet = (code: string) => {
        if (!activeTab) return;
        const separator = activeTab.content.endsWith('\n') || activeTab.content === '' ? '' : '\n';
        updateActiveTabContent(`${activeTab.content}${separator}${code}`);
    };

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
                    {workspace && (
                        <button
                            type="button"
                            className="workspace__button workspace__button--secondary"
                            onClick={() => setShowTools((visible) => !visible)}
                            aria-expanded={showTools}
                            aria-controls="workspace-tools-panel"
                        >
                            {showTools ? 'Hide tools' : 'Tools'}
                        </button>
                    )}
                    {activeTab && pluginToolbarActions.map((action) => (
                        <button
                            key={action.id}
                            type="button"
                            className="workspace__button workspace__button--secondary"
                            onClick={() => {
                                if (action.commandId === 'formatter.formatDocument') {
                                    handleFormatDocument();
                                }
                            }}
                            title={action.label}
                        >
                            {action.icon ? `${action.icon} ${action.label}` : action.label}
                        </button>
                    ))}
                    {activeTab && pluginSnippets.length > 0 && (
                        <select
                            className="workspace__button workspace__button--secondary"
                            aria-label="Insert snippet"
                            value=""
                            onChange={(e) => {
                                const snippet = pluginSnippets.find((s) => s.id === e.target.value);
                                if (snippet) handleInsertSnippet(snippet.code);
                            }}
                        >
                            <option value="" disabled>
                                + Snippet
                            </option>
                            {pluginSnippets.map((s) => (
                                <option key={s.id} value={s.id}>
                                    {s.label}
                                </option>
                            ))}
                        </select>
                    )}
                    {pluginThemes.length > 0 && (
                        <select
                            className="workspace__button workspace__button--secondary"
                            aria-label="Studio theme"
                            value={activeThemeId}
                            onChange={(e) => setActiveThemeId(e.target.value)}
                        >
                            {pluginThemes.map((t) => (
                                <option key={t.id} value={t.id}>
                                    {t.name}
                                </option>
                            ))}
                        </select>
                    )}
                    <button
                        type="button"
                        className="workspace__button workspace__button--secondary"
                        onClick={() => setShowAiStudio((v) => !v)}
                        aria-expanded={showAiStudio}
                    >
                        {showAiStudio ? 'Hide AI' : 'AI Studio'}
                    </button>
                    <button
                        type="button"
                        className="workspace__button workspace__button--secondary"
                        onClick={() => setShowPlugins(true)}
                    >
                        Plugins ({enabledPlugins.length})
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
                        <div className="workspace__explorer-heading">EXPLORER</div>
                        <label className="workspace__file-search">
                            <span className="sr-only">Filter files</span>
                            <input
                                type="search"
                                aria-label="Filter files"
                                placeholder="Filter files"
                                value={fileSearch}
                                onChange={(event) => {
                                    setFileSearch(event.target.value);
                                    if (event.target.value.trim()) setCollapsedDirectories(new Set());
                                }}
                            />
                        </label>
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
                            {visibleEntries.map((entry) =>
                                entry.kind === 'directory' ? (
                                    <button
                                        type="button"
                                        className="workspace__directory"
                                        key={entry.path}
                                        style={{ paddingInlineStart: `${12 + entry.depth * 14}px` }}
                                        role="treeitem"
                                        aria-level={entry.depth + 1}
                                        aria-expanded={!collapsedDirectories.has(entry.path)}
                                        onClick={() =>
                                            setCollapsedDirectories((directories) => {
                                                const next = new Set(directories);
                                                if (next.has(entry.path)) next.delete(entry.path);
                                                else next.add(entry.path);
                                                return next;
                                            })
                                        }
                                    >
                                        <span aria-hidden="true">
                                            {collapsedDirectories.has(entry.path) ? '▸' : '⌄'}
                                        </span>
                                        {entry.name}
                                    </button>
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
                            {visibleEntries.length === 0 && (
                                <p className="workspace__empty-files">
                                    {fileSearch
                                        ? 'No files match this filter.'
                                        : 'This project does not contain any files yet.'}
                                </p>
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
                                            {tabIsDirty && (
                                                <span className="workspace__tab-dirty" aria-hidden="true">
                                                    ●
                                                </span>
                                            )}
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
                                    <h1>Code in Ruang</h1>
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
                    {workspace && (
                        <div id="workspace-tools-panel">
                            <WorkspaceToolsPanel key={workspaceSession} workspace={workspace} hidden={!showTools} />
                        </div>
                    )}
                </div>
                {showAiStudio && (
                    <IdeAiPanel
                        activeFilePath={activeTab?.entry.path ?? null}
                        activeFileContent={activeTab?.content ?? ''}
                        activeLanguage={language ?? 'text'}
                        aiTools={pluginAiTools}
                        onClose={() => setShowAiStudio(false)}
                    />
                )}
            </div>

            {showPlugins && (
                <PluginManagerPanel
                    plugins={plugins}
                    onRefresh={refreshPlugins}
                    onClose={() => setShowPlugins(false)}
                    onSelectTheme={setActiveThemeId}
                    activeThemeId={activeThemeId}
                />
            )}

            <footer
                className="workspace__statusbar"
                style={
                    activeTheme
                        ? {
                              borderTopColor: activeTheme.accent,
                              backgroundColor: activeTheme.background,
                              color: activeTheme.foreground,
                          }
                        : undefined
                }
            >
                <span>{activeTab ? (isDirty ? 'Unsaved changes' : 'Saved') : 'Ready'}</span>
                <span>{activeTab ? `${language} · ${lineCount} lines` : 'Text files up to 1 MB'}</span>
            </footer>
        </section>
    );
}
