/**
 * Shared URL Constants
 */

export const GEMINI_APP_URL = 'https://gemini.google.com/app';
export const GITHUB_REPO_URL = 'https://github.com/tukuk/gemini-browser';
export const GITHUB_REPO_API_URL = 'https://api.github.com/repos/tukuk/gemini-browser';

export const PROJECT_TOOL_LINKS = [
    { id: 'litert', label: 'LiteRT', url: 'https://ai.google.dev/edge/litert' },
    { id: 'android-studio', label: 'Android Studio Canary', url: 'https://developer.android.com/studio/preview' },
    { id: 'mediapipe', label: 'MediaPipe', url: 'https://developers.google.com/edge/mediapipe/solutions' },
    { id: 'mediapipe-samples', label: 'MediaPipe Samples', url: 'https://github.com/google-ai-edge/mediapipe-samples' },
    {
        id: 'mediapipe-web',
        label: 'MediaPipe Web Demos',
        url: 'https://google-ai-edge.github.io/mediapipe-samples-web/#/home',
    },
    { id: 'model-explorer', label: 'Model Explorer', url: 'https://github.com/google-ai-edge/model-explorer' },
    { id: 'ai-edge-gallery', label: 'AI Edge Gallery', url: 'https://github.com/google-ai-edge/gallery' },
    { id: 'antigravity', label: 'Google Antigravity', url: 'https://antigravity.google/download' },
    {
        id: 'chromeos-recovery',
        label: 'ChromeOS Recovery Guide',
        url: 'https://support.google.com/chromebook/answer/1080595?hl=en',
    },
] as const;
