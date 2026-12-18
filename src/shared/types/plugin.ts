/**
 * Shared types for the Ruang / Gemini Browser Plugin System.
 * Supports coding plugins (languages, snippets, formatters, linters, themes)
 * and general-purpose plugins (custom panels, commands, toolbar actions, AI tools).
 */

export type PluginCategory = 'coding' | 'theme' | 'ai' | 'productivity' | 'general';

export interface PluginCommandContribution {
    id: string;
    title: string;
    description?: string;
    shortcut?: string;
    /** Optional JavaScript body or action key executed when invoked */
    action?: string;
}

export interface PluginPanelContribution {
    id: string;
    title: string;
    icon?: string;
    /** HTML or Markdown content rendered in the custom plugin panel */
    content?: string;
}

export interface PluginSnippetContribution {
    id: string;
    label: string;
    language?: string;
    code: string;
    description?: string;
}

export interface PluginThemeContribution {
    id: string;
    name: string;
    background: string;
    foreground: string;
    accent: string;
    editorBackground?: string;
}

export interface PluginAiToolContribution {
    id: string;
    title: string;
    description?: string;
    /** Prompt template; supports {{code}}, {{filename}}, {{language}} */
    promptTemplate: string;
}

export interface PluginToolbarActionContribution {
    id: string;
    label: string;
    icon?: string;
    commandId: string;
}

export interface PluginContributes {
    commands?: PluginCommandContribution[];
    panels?: PluginPanelContribution[];
    snippets?: PluginSnippetContribution[];
    themes?: PluginThemeContribution[];
    aiTools?: PluginAiToolContribution[];
    toolbarActions?: PluginToolbarActionContribution[];
}

export interface PluginManifest {
    id: string;
    name: string;
    version: string;
    description: string;
    author?: string;
    category: PluginCategory;
    /** Optional relative path to JS entry file inside the plugin folder */
    main?: string;
    contributes?: PluginContributes;
}

export interface InstalledPlugin {
    manifest: PluginManifest;
    enabled: boolean;
    source: 'builtin' | 'local';
    path?: string;
    installedAt: string;
    error?: string;
}
