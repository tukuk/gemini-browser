/* @vitest-environment jsdom */

import { describe, expect, it } from 'vitest';

import { getCodeLanguage } from '../../../../../src/renderer/components/workspace/language';

describe('getCodeLanguage', () => {
    it.each([
        ['src/App.tsx', 'TypeScript'],
        ['app/build.gradle', 'Groovy'],
        ['src/Main.kt', 'Kotlin'],
        ['public/index.html', 'HTML'],
    ])('selects syntax support for %s', (filePath, label) => {
        expect(getCodeLanguage(filePath)).toMatchObject({ label, extension: expect.anything() });
    });

    it('uses plain text for unsupported file types', () => {
        expect(getCodeLanguage('LICENSE')).toEqual({ label: 'Plain Text', extension: null });
    });
});