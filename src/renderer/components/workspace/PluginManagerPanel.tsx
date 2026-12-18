import { useState, type FormEvent } from 'react';
import type { InstalledPlugin, PluginCategory, PluginManifest } from '../../../shared/types/plugin';

interface PluginManagerPanelProps {
    plugins: InstalledPlugin[];
    onRefresh: () => Promise<void>;
    onClose: () => void;
    onSelectTheme?: (themeId: string) => void;
    activeThemeId?: string;
}

const CATEGORIES: Array<{ id: 'all' | PluginCategory; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'coding', label: 'Coding' },
    { id: 'ai', label: 'AI' },
    { id: 'theme', label: 'Themes' },
    { id: 'productivity', label: 'Productivity' },
    { id: 'general', label: 'General' },
];

export function PluginManagerPanel({
    plugins,
    onRefresh,
    onClose,
}: PluginManagerPanelProps) {
    const [category, setCategory] = useState<'all' | PluginCategory>('all');
    const [search, setSearch] = useState('');
    const [busyId, setBusyId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [showCreate, setShowCreate] = useState(false);

    // Quick custom plugin form state
    const [customId, setCustomId] = useState('custom.my-plugin');
    const [customName, setCustomName] = useState('My Custom Plugin');
    const [customCategory, setCustomCategory] = useState<PluginCategory>('coding');
    const [customDescription, setCustomDescription] = useState('Custom coding helper or general plugin');
    const [customSnippet, setCustomSnippet] = useState('console.log("Hello from plugin!");');

    const filtered = plugins.filter((p) => {
        if (category !== 'all' && p.manifest.category !== category) return false;
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return (
            p.manifest.name.toLowerCase().includes(q) ||
            p.manifest.description.toLowerCase().includes(q) ||
            p.manifest.id.toLowerCase().includes(q)
        );
    });

    const handleToggle = async (plugin: InstalledPlugin) => {
        setError(null);
        setBusyId(plugin.manifest.id);
        try {
            await window.electronAPI?.togglePlugin(plugin.manifest.id, !plugin.enabled);
            await onRefresh();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to toggle plugin.');
        } finally {
            setBusyId(null);
        }
    };

    const handleInstallFolder = async () => {
        setError(null);
        try {
            const installed = await window.electronAPI?.installPluginFromFolder();
            if (installed) {
                await onRefresh();
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to install plugin from folder.');
        }
    };

    const handleUninstall = async (id: string) => {
        setError(null);
        setBusyId(id);
        try {
            await window.electronAPI?.uninstallPlugin(id);
            await onRefresh();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to uninstall plugin.');
        } finally {
            setBusyId(null);
        }
    };

    const handleCreateCustom = async (e: FormEvent) => {
        e.preventDefault();
        setError(null);
        const manifest: PluginManifest = {
            id: customId.trim(),
            name: customName.trim(),
            version: '1.0.0',
            description: customDescription.trim(),
            author: 'You',
            category: customCategory,
            contributes: customSnippet.trim()
                ? {
                      snippets: [
                          {
                              id: `${customId.trim()}.snippet`,
                              label: `${customName.trim()} Snippet`,
                              code: customSnippet,
                          },
                      ],
                  }
                : {},
        };
        try {
            await window.electronAPI?.installPluginFromManifest(manifest);
            setShowCreate(false);
            await onRefresh();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to create plugin.');
        }
    };

    return (
        <div className="ide-plugin-modal-backdrop" role="dialog" aria-label="Plugin Manager">
            <div className="ide-plugin-modal">
                <div className="ide-plugin-header">
                    <div>
                        <h3>IDE Studio Plugins</h3>
                        <p className="ide-plugin-subtitle">
                            Install coding tools, AI assistants, themes, snippets, or custom local plugins.
                        </p>
                    </div>
                    <div className="ide-plugin-header-actions">
                        <button type="button" className="workspace-btn" onClick={handleInstallFolder}>
                            + Install Folder
                        </button>
                        <button
                            type="button"
                            className="workspace-btn"
                            onClick={() => setShowCreate((v) => !v)}
                        >
                            {showCreate ? 'Cancel' : '+ Create Plugin'}
                        </button>
                        <button type="button" className="workspace-btn" onClick={onClose}>
                            Close
                        </button>
                    </div>
                </div>

                {error && <div className="workspace-error">{error}</div>}

                {showCreate && (
                    <form className="ide-plugin-create-form" onSubmit={handleCreateCustom}>
                        <div className="ide-plugin-form-row">
                            <input
                                type="text"
                                value={customId}
                                onChange={(e) => setCustomId(e.target.value)}
                                placeholder="Plugin ID (e.g. custom.my-plugin)"
                                required
                            />
                            <input
                                type="text"
                                value={customName}
                                onChange={(e) => setCustomName(e.target.value)}
                                placeholder="Plugin Name"
                                required
                            />
                            <select
                                value={customCategory}
                                onChange={(e) => setCustomCategory(e.target.value as PluginCategory)}
                            >
                                <option value="coding">Coding</option>
                                <option value="ai">AI</option>
                                <option value="theme">Theme</option>
                                <option value="productivity">Productivity</option>
                                <option value="general">General</option>
                            </select>
                        </div>
                        <input
                            type="text"
                            value={customDescription}
                            onChange={(e) => setCustomDescription(e.target.value)}
                            placeholder="Description"
                        />
                        <textarea
                            rows={3}
                            value={customSnippet}
                            onChange={(e) => setCustomSnippet(e.target.value)}
                            placeholder="Optional code snippet contributed by this plugin"
                        />
                        <button type="submit" className="workspace-btn workspace-btn-primary">
                            Install Custom Plugin
                        </button>
                    </form>
                )}

                <div className="ide-plugin-filters">
                    <input
                        type="search"
                        className="workspace-search-input"
                        placeholder="Search plugins..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                    <div className="ide-plugin-categories">
                        {CATEGORIES.map((cat) => (
                            <button
                                key={cat.id}
                                type="button"
                                className={`ide-plugin-cat-btn ${category === cat.id ? 'active' : ''}`}
                                onClick={() => setCategory(cat.id)}
                            >
                                {cat.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="ide-plugin-list">
                    {filtered.length === 0 ? (
                        <div className="ide-plugin-empty">No plugins match your filter.</div>
                    ) : (
                        filtered.map((plugin) => (
                            <div key={plugin.manifest.id} className="ide-plugin-card">
                                <div className="ide-plugin-card-info">
                                    <div className="ide-plugin-card-title">
                                        <strong>{plugin.manifest.name}</strong>
                                        <span className="ide-plugin-badge">{plugin.manifest.category}</span>
                                        <span className="ide-plugin-version">v{plugin.manifest.version}</span>
                                        {plugin.source === 'builtin' && (
                                            <span className="ide-plugin-badge builtin">Built-in</span>
                                        )}
                                    </div>
                                    <p className="ide-plugin-card-desc">{plugin.manifest.description}</p>
                                    {plugin.error && <p className="workspace-error">{plugin.error}</p>}
                                </div>
                                <div className="ide-plugin-card-actions">
                                    <button
                                        type="button"
                                        className={`workspace-btn ${plugin.enabled ? 'workspace-btn-primary' : ''}`}
                                        disabled={busyId === plugin.manifest.id}
                                        onClick={() => handleToggle(plugin)}
                                    >
                                        {plugin.enabled ? 'Enabled' : 'Disabled'}
                                    </button>
                                    {plugin.source === 'local' && (
                                        <button
                                            type="button"
                                            className="workspace-btn"
                                            disabled={busyId === plugin.manifest.id}
                                            onClick={() => handleUninstall(plugin.manifest.id)}
                                        >
                                            Uninstall
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>
        </div>
    );
}
