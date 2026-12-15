import { useEffect, useRef } from 'react';

import { basicSetup } from 'codemirror';
import { EditorState, Prec } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { getCodeLanguage } from './language';

interface CodeEditorProps {
    filePath: string;
    value: string;
    onChange: (value: string) => void;
    onSave: () => void;
}

const editorTheme = EditorView.theme(
    {
        '&': {
            height: '100%',
            backgroundColor: 'var(--bg-primary)',
            color: 'var(--text-primary)',
            fontSize: '13px',
        },
        '.cm-scroller': {
            fontFamily: '"SFMono-Regular", Consolas, "Liberation Mono", monospace',
            lineHeight: '21px',
        },
        '.cm-gutters': {
            backgroundColor: 'var(--bg-secondary)',
            color: 'var(--text-secondary)',
            borderRight: '1px solid var(--border-color)',
        },
        '.cm-activeLine, .cm-activeLineGutter': {
            backgroundColor: 'var(--active-bg)',
        },
        '.cm-cursor': {
            borderLeftColor: 'var(--text-primary)',
        },
    },
    { dark: true },
);

export function CodeEditor({ filePath, value, onChange, onSave }: CodeEditorProps) {
    const editorElementRef = useRef<HTMLDivElement>(null);
    const initialValueRef = useRef(value);
    const callbacksRef = useRef({ onChange, onSave });
    const language = getCodeLanguage(filePath);

    useEffect(() => {
        callbacksRef.current = { onChange, onSave };
    }, [onChange, onSave]);

    useEffect(() => {
        const parent = editorElementRef.current;
        if (!parent) return;

        const languageExtension = getCodeLanguage(filePath).extension;
        const editor = new EditorView({
            state: EditorState.create({
                doc: initialValueRef.current,
                extensions: [
                    basicSetup,
                    languageExtension ?? [],
                    editorTheme,
                    Prec.high(
                        keymap.of([
                            {
                                key: 'Mod-s',
                                run: () => {
                                    callbacksRef.current.onSave();
                                    return true;
                                },
                            },
                        ]),
                    ),
                    EditorView.contentAttributes.of({
                        'aria-label': 'Code editor',
                        'aria-multiline': 'true',
                        role: 'textbox',
                        spellcheck: 'false',
                        autocapitalize: 'off',
                        autocomplete: 'off',
                        autocorrect: 'off',
                    }),
                    EditorView.updateListener.of((update) => {
                        if (update.docChanged) {
                            callbacksRef.current.onChange(update.state.doc.toString());
                        }
                    }),
                ],
            }),
            parent,
        });

        return () => editor.destroy();
    }, [filePath]);

    return (
        <div
            ref={editorElementRef}
            className="workspace__code-editor"
            data-language={language.label}
            data-testid={`code-editor-${filePath}`}
        />
    );
}