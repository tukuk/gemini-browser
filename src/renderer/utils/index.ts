/**
 * Utility modules for the Ruang application.
 */

export { getPlatform, isMacOS, isWindows, isLinux, usesCustomWindowControls } from './platform';
export type { Platform } from './platform';
export { createRendererLogger, type Logger } from './logger';
