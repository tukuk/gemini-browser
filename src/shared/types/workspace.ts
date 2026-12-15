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
