import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { java } from '@codemirror/lang-java';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { python } from '@codemirror/lang-python';
import { xml } from '@codemirror/lang-xml';
import { yaml } from '@codemirror/lang-yaml';
import { StreamLanguage } from '@codemirror/language';
import { type Extension } from '@codemirror/state';
import { c, cpp, kotlin } from '@codemirror/legacy-modes/mode/clike';
import { groovy } from '@codemirror/legacy-modes/mode/groovy';

type CodeLanguage = {
    label: string;
    extension: Extension | null;
};

export function getCodeLanguage(filePath: string): CodeLanguage {
    const extension = filePath.split('.').pop()?.toLowerCase() ?? '';

    if (extension === 'ts' || extension === 'tsx') {
        return { label: 'TypeScript', extension: javascript({ typescript: true, jsx: extension === 'tsx' }) };
    }

    if (extension === 'js' || extension === 'jsx' || extension === 'mjs' || extension === 'cjs') {
        return { label: 'JavaScript', extension: javascript({ jsx: extension === 'jsx' }) };
    }

    switch (extension) {
        case 'css':
            return { label: 'CSS', extension: css() };
        case 'html':
        case 'htm':
            return { label: 'HTML', extension: html() };
        case 'java':
            return { label: 'Java', extension: java() };
        case 'json':
        case 'jsonc':
            return { label: 'JSON', extension: json() };
        case 'md':
        case 'markdown':
            return { label: 'Markdown', extension: markdown() };
        case 'py':
            return { label: 'Python', extension: python() };
        case 'xml':
        case 'svg':
            return { label: 'XML', extension: xml() };
        case 'yaml':
        case 'yml':
            return { label: 'YAML', extension: yaml() };
        case 'c':
        case 'h':
            return { label: 'C', extension: StreamLanguage.define(c) };
        case 'cc':
        case 'cpp':
        case 'cxx':
        case 'hpp':
            return { label: 'C++', extension: StreamLanguage.define(cpp) };
        case 'kt':
        case 'kts':
            return { label: 'Kotlin', extension: StreamLanguage.define(kotlin) };
        case 'gradle':
        case 'groovy':
            return { label: 'Groovy', extension: StreamLanguage.define(groovy) };
        default:
            return { label: 'Plain Text', extension: null };
    }
}