export interface WorkspaceFileEntry {
    path: string;
    name: string;
    kind: 'directory' | 'file';
    depth: number;
}

export interface WorkspaceInfo {
    rootName: string;
    entries: WorkspaceFileEntry[];
    truncated: boolean;
}

export interface WorkspaceTaskEvent {
    runId: string;
    type: 'output' | 'error' | 'exit';
    stream?: 'stdout' | 'stderr';
    text?: string;
    exitCode?: number | null;
    signal?: string | null;
}
