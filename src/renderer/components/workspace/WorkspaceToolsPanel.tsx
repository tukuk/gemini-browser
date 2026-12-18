import { useEffect, useRef, useState, type FormEvent } from 'react';

import type { WorkspaceInfo, WorkspaceTaskEvent } from '../../../shared/types/workspace';

const MAX_OUTPUT_CHARS = 50_000;

interface WorkspaceToolsPanelProps {
    workspace: WorkspaceInfo;
    hidden: boolean;
}

function createRunId(): string {
    return (
        window.crypto?.randomUUID?.() ??
        'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
            const random = Math.floor(Math.random() * 16);
            return (character === 'x' ? random : (random & 0x3) | 0x8).toString(16);
        })
    );
}

function appendOutput(previous: string, next: string): string {
    return `${previous}${next}`.slice(-MAX_OUTPUT_CHARS);
}

export function WorkspaceToolsPanel({ workspace, hidden }: WorkspaceToolsPanelProps) {
    const [activePanel, setActivePanel] = useState<'tasks' | 'terminal' | 'preview'>('tasks');
    const [scripts, setScripts] = useState<string[]>([]);
    const [selectedScript, setSelectedScript] = useState('');
    const [runId, setRunId] = useState<string | null>(null);
    const [activeRunKind, setActiveRunKind] = useState<'script' | 'terminal' | null>(null);
    const [output, setOutput] = useState('');
    const [terminalOutput, setTerminalOutput] = useState('');
    const [terminalInput, setTerminalInput] = useState('');
    const [isSendingTerminal, setIsSendingTerminal] = useState(false);
    const [taskError, setTaskError] = useState<string | null>(null);
    const [previewInput, setPreviewInput] = useState('http://localhost:5173');
    const [previewUrl, setPreviewUrl] = useState('');
    const [previewError, setPreviewError] = useState<string | null>(null);
    const [previewVersion, setPreviewVersion] = useState(0);
    const activeRunIdRef = useRef<string | null>(null);
    const activeRunKindRef = useRef<'script' | 'terminal' | null>(null);

    useEffect(() => {
        let isMounted = true;
        const api = window.electronAPI;
        if (!api) return;

        api.getWorkspaceScripts()
            .then((projectScripts) => {
                if (!isMounted) return;
                setScripts(projectScripts);
                setSelectedScript((current) => {
                    if (projectScripts.includes(current)) return current;
                    return (
                        ['dev', 'start', 'build'].find((name) => projectScripts.includes(name)) ??
                        projectScripts[0] ??
                        ''
                    );
                });
            })
            .catch((cause: unknown) => {
                if (isMounted) setTaskError(cause instanceof Error ? cause.message : 'Could not load project scripts.');
            });

        return () => {
            isMounted = false;
        };
    }, [workspace]);

    useEffect(() => {
        const api = window.electronAPI;
        if (!api) return;

        return api.onWorkspaceTaskEvent((event: WorkspaceTaskEvent) => {
            if (event.runId !== activeRunIdRef.current) return;

            if (event.type === 'output') {
                if (activeRunKindRef.current === 'terminal') {
                    setTerminalOutput((current) => appendOutput(current, event.text ?? ''));
                } else {
                    setOutput((current) => appendOutput(current, event.text ?? ''));
                }
                return;
            }

            if (event.type === 'error') {
                const message = `\n[error] ${event.text ?? 'Task failed.'}\n`;
                if (activeRunKindRef.current === 'terminal') {
                    setTerminalOutput((current) => appendOutput(current, message));
                } else {
                    setOutput((current) => appendOutput(current, message));
                }
            } else {
                const status = event.signal ? `signal ${event.signal}` : `exit code ${event.exitCode ?? 'unknown'}`;
                const message = `\n[process ended: ${status}]\n`;
                if (activeRunKindRef.current === 'terminal') {
                    setTerminalOutput((current) => appendOutput(current, message));
                } else {
                    setOutput((current) => appendOutput(current, message));
                }
            }
            activeRunIdRef.current = null;
            activeRunKindRef.current = null;
            setRunId(null);
            setActiveRunKind(null);
        });
    }, []);

    useEffect(
        () => () => {
            const activeRunId = activeRunIdRef.current;
            if (activeRunId) void window.electronAPI?.stopWorkspaceScript(activeRunId).catch(() => undefined);
        },
        []
    );

    const handleRun = async () => {
        const api = window.electronAPI;
        if (!api || !selectedScript || activeRunIdRef.current) return;

        const id = createRunId();
        activeRunIdRef.current = id;
        activeRunKindRef.current = 'script';
        setRunId(id);
        setActiveRunKind('script');
        setOutput('');
        setTaskError(null);
        try {
            await api.runWorkspaceScript(selectedScript, id);
        } catch (cause) {
            if (activeRunIdRef.current === id) {
                activeRunIdRef.current = null;
                activeRunKindRef.current = null;
                setRunId(null);
                setActiveRunKind(null);
            }
            setTaskError(cause instanceof Error ? cause.message : 'Could not run the selected project script.');
        }
    };

    const handleStop = async () => {
        const activeRunId = activeRunIdRef.current;
        if (!activeRunId) return;
        try {
            await window.electronAPI?.stopWorkspaceScript(activeRunId);
        } catch (cause) {
            setTaskError(cause instanceof Error ? cause.message : 'Could not stop the project script.');
        }
    };

    const handleTerminalSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const api = window.electronAPI;
        const command = terminalInput.trim();
        if (!api || !command || isSendingTerminal) return;
        if (activeRunIdRef.current && activeRunKindRef.current !== 'terminal') {
            setTaskError('Stop the running project script before opening a terminal.');
            return;
        }

        setIsSendingTerminal(true);
        let terminalId = activeRunIdRef.current;
        setTaskError(null);
        try {
            if (!terminalId) {
                terminalId = createRunId();
                activeRunIdRef.current = terminalId;
                activeRunKindRef.current = 'terminal';
                setRunId(terminalId);
                setActiveRunKind('terminal');
                setTerminalOutput('');
                await api.openWorkspaceTerminal(terminalId);
            }
            setTerminalOutput((current) => appendOutput(current, `${workspace.rootName}$ ${command}\n`));
            await api.writeWorkspaceTerminal(terminalId, command);
            setTerminalInput('');
        } catch (cause) {
            if (terminalId && activeRunIdRef.current === terminalId) {
                try {
                    await api.stopWorkspaceScript(terminalId);
                } catch {
                    // The process may already have exited; keep the original input error visible.
                }
                activeRunIdRef.current = null;
                activeRunKindRef.current = null;
                setRunId(null);
                setActiveRunKind(null);
            }
            setTaskError(cause instanceof Error ? cause.message : 'Could not send this terminal command.');
        } finally {
            setIsSendingTerminal(false);
        }
    };

    const handlePreview = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setPreviewError(null);
        try {
            const normalizedUrl = await window.electronAPI?.prepareWorkspacePreview(previewInput);
            if (!normalizedUrl) throw new Error('The browser preview API is unavailable.');
            setPreviewUrl(normalizedUrl);
            setPreviewVersion((version) => version + 1);
        } catch (cause) {
            setPreviewError(cause instanceof Error ? cause.message : 'Could not open this local preview URL.');
        }
    };

    const handleDebugPreview = async () => {
        const api = window.electronAPI;
        if (!api) {
            setPreviewError('The desktop preview API is unavailable.');
            return;
        }

        try {
            await api.toggleWorkspaceDevTools();
            setPreviewError(null);
        } catch (cause) {
            setPreviewError(cause instanceof Error ? cause.message : 'Could not toggle preview DevTools.');
        }
    };

    return (
        <section className="workspace__tools-panel" aria-label="Project tools" hidden={hidden}>
            <header className="workspace__tools-header">
                <div className="workspace__tools-tabs" aria-label="Project tool panels">
                    <button
                        type="button"
                        aria-pressed={activePanel === 'tasks'}
                        onClick={() => setActivePanel('tasks')}
                    >
                        Tasks
                    </button>
                    <button
                        type="button"
                        aria-pressed={activePanel === 'terminal'}
                        onClick={() => setActivePanel('terminal')}
                    >
                        Terminal
                    </button>
                    <button
                        type="button"
                        aria-pressed={activePanel === 'preview'}
                        onClick={() => setActivePanel('preview')}
                    >
                        Preview
                    </button>
                </div>
            </header>

            <div className="workspace__tools-content" hidden={activePanel !== 'tasks'}>
                <div className="workspace__task-controls">
                    <label>
                        <span>Project script</span>
                        <select
                            aria-label="Project script"
                            value={selectedScript}
                            onChange={(event) => setSelectedScript(event.target.value)}
                            disabled={scripts.length === 0 || runId !== null}
                        >
                            {scripts.map((script) => (
                                <option key={script} value={script}>
                                    {script}
                                </option>
                            ))}
                        </select>
                    </label>
                    <button type="button" onClick={() => void handleRun()} disabled={!selectedScript || runId !== null}>
                        Run
                    </button>
                    <button type="button" onClick={() => void handleStop()} disabled={runId === null}>
                        Stop
                    </button>
                    <button type="button" onClick={() => setOutput('')} disabled={!output}>
                        Clear output
                    </button>
                    <span className="workspace__task-status" role="status">
                        {runId
                            ? activeRunKind === 'terminal'
                                ? 'Terminal running'
                                : `Running npm run ${selectedScript}`
                            : 'Ready'}
                    </span>
                </div>
                {taskError && (
                    <p className="workspace__tool-error" role="alert">
                        {taskError}
                    </p>
                )}
                {scripts.length === 0 && !taskError && (
                    <p className="workspace__tool-empty">This project has no valid scripts in package.json.</p>
                )}
                <pre className="workspace__task-output" role="log" aria-label="Task output" aria-live="polite">
                    {output || 'Select a project script to run. Output will appear here.'}
                </pre>
            </div>

            <div className="workspace__tools-content" hidden={activePanel !== 'terminal'}>
                {taskError && (
                    <p className="workspace__tool-error" role="alert">
                        {taskError}
                    </p>
                )}
                <pre className="workspace__task-output" role="log" aria-label="Terminal output" aria-live="polite">
                    {terminalOutput || `Project terminal: ${workspace.rootName}\nType a command below to start.`}
                </pre>
                <form className="workspace__terminal-controls" onSubmit={(event) => void handleTerminalSubmit(event)}>
                    <label htmlFor="workspace-terminal-command">{workspace.rootName} $</label>
                    <input
                        id="workspace-terminal-command"
                        type="text"
                        aria-label="Terminal command"
                        value={terminalInput}
                        onChange={(event) => setTerminalInput(event.target.value)}
                        placeholder="Enter a command"
                        maxLength={8192}
                        autoComplete="off"
                        disabled={isSendingTerminal || (runId !== null && activeRunKind !== 'terminal')}
                    />
                    <button type="submit" disabled={!terminalInput.trim() || isSendingTerminal}>
                        Send
                    </button>
                    <button type="button" onClick={() => void handleStop()} disabled={runId === null}>
                        Stop
                    </button>
                </form>
                <p className="workspace__tool-empty">
                    Runs commands in the selected project folder. Interactive TTY programs are not supported.
                </p>
            </div>

            <div className="workspace__tools-content workspace__preview" hidden={activePanel !== 'preview'}>
                <form className="workspace__preview-controls" onSubmit={(event) => void handlePreview(event)}>
                    <label>
                        <span>Local preview URL</span>
                        <input
                            type="url"
                            aria-label="Local preview URL"
                            value={previewInput}
                            onChange={(event) => setPreviewInput(event.target.value)}
                            placeholder="http://localhost:5173"
                        />
                    </label>
                    <button type="submit">Open preview</button>
                    {previewUrl && (
                        <>
                            <button type="button" onClick={() => setPreviewVersion((version) => version + 1)}>
                                Refresh
                            </button>
                            <button type="button" onClick={() => void handleDebugPreview()}>
                                Debug preview
                            </button>
                        </>
                    )}
                </form>
                {previewError && (
                    <p className="workspace__tool-error" role="alert">
                        {previewError}
                    </p>
                )}
                {previewUrl ? (
                    <iframe
                        key={`${previewUrl}-${previewVersion}`}
                        className="workspace__preview-frame"
                        src={previewUrl}
                        title={`${workspace.rootName} local preview`}
                        sandbox="allow-forms allow-scripts"
                    />
                ) : (
                    <p className="workspace__tool-empty">
                        Preview accepts HTTP servers on localhost or loopback IPs only.
                    </p>
                )}
            </div>
        </section>
    );
}
