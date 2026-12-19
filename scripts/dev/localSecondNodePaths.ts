import path from 'node:path';

/** Outside per-chat 1000–1019 block so node2 can run beside slot-0 dev on :1000. */
export const LOCAL_NODE2_PORT = 1020;
export const LOCAL_NODE2_HMR_PORT = 1120;
export const LOCAL_NODE2_DATABASE = 'AppEndLocalNode2';
export const LOCAL_NODE2_DIR = path.join('.appendo', 'local-node2');
export const LOCAL_NODE2_SETTINGS_PATH = path.join(LOCAL_NODE2_DIR, 'settings.json');
export const LOCAL_NODE2_GATE_MARKER = path.join(LOCAL_NODE2_DIR, 'gate-zero-passed.json');
export const LOCAL_NODE2_INSTANCE = 'local-node2';
export const LOCAL_NODE2_NAME = 'local-node-2-test';