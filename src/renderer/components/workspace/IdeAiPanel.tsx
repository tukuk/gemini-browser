import { useState, type FormEvent } from 'react';
import type { PluginAiToolContribution } from '../../../shared/types/plugin';

interface IdeAiPanelProps {
    activeFilePath: string | null;
    activeFileContent: string;
    activeLanguage: string;
    aiTools: PluginAiToolContribution[];
    onClose: () => void;
}

export function IdeAiPanel({
    activeFilePath,
    activeFileContent,
    activeLanguage,
    aiTools,
    onClose,
}: IdeAiPanelProps) {
    const [customPrompt, setCustomPrompt] = useState('');
    const [generatedPrompt, setGeneratedPrompt] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);

    const buildPrompt = (template: string) => {
        const filename = activeFilePath ?? 'untitled';
        const snippet = activeFileContent.slice(0, 6000);
        return template
            .split('{{filename}}')
            .join(filename)
            .split('{{language}}')
            .join(activeLanguage)
            .split('{{code}}')
            .join(snippet);
    };

    const handleRunTool = async (tool: PluginAiToolContribution) => {
        const prompt = buildPrompt(tool.promptTemplate);
        setGeneratedPrompt(prompt);
        setCopied(false);
        try {
            await navigator.clipboard?.writeText(prompt);
            setCopied(true);
        } catch {
            // Clipboard may be unavailable in headless tests
        }
    };

    const handleCustomSubmit = async (e: FormEvent) => {
        e.preventDefault();
        if (!customPrompt.trim()) return;
        const prompt = activeFilePath
            ? `${customPrompt.trim()}\n\nFile: \`${activeFilePath}\` (${activeLanguage})\n\`\`\`${activeLanguage}\n${activeFileContent.slice(0, 6000)}\n\`\`\``
            : customPrompt.trim();
        setGeneratedPrompt(prompt);
        setCopied(false);
        try {
            await navigator.clipboard?.writeText(prompt);
            setCopied(true);
        } catch {
            // Ignore clipboard errors
        }
    };

    return (
        <aside className="ide-ai-panel" aria-label="AI Coding Assistant">
            <div className="ide-ai-header">
                <strong>AI Studio</strong>
                <button type="button" className="workspace-btn" onClick={onClose}>
                    Close
                </button>
            </div>
            <div className="ide-ai-context">
                <span>Context: {activeFilePath ?? 'No file open'}</span>
            </div>

            <div className="ide-ai-tools">
                {aiTools.length === 0 ? (
                    <p className="ide-ai-empty">Enable an AI plugin to see quick actions.</p>
                ) : (
                    aiTools.map((tool) => (
                        <button
                            key={tool.id}
                            type="button"
                            className="workspace-btn ide-ai-tool-btn"
                            onClick={() => handleRunTool(tool)}
                            title={tool.description}
                        >
                            {tool.title}
                        </button>
                    ))
                )}
            </div>

            <form className="ide-ai-form" onSubmit={handleCustomSubmit}>
                <textarea
                    rows={3}
                    value={customPrompt}
                    onChange={(e) => setCustomPrompt(e.target.value)}
                    placeholder="Ask Gemini about your code..."
                />
                <button type="submit" className="workspace-btn workspace-btn-primary">
                    Prepare Prompt for Gemini
                </button>
            </form>

            {generatedPrompt && (
                <div className="ide-ai-output">
                    <div className="ide-ai-output-header">
                        <span>{copied ? 'Copied to clipboard! Paste in Gemini tab.' : 'Prepared Prompt:'}</span>
                    </div>
                    <pre className="ide-ai-preview">{generatedPrompt}</pre>
                </div>
            )}
        </aside>
    );
}
