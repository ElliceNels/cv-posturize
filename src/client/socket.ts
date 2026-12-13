/** Connect to this app's server over WebSocket. */

/** ws:// from http:// page, wss:// from https://. */
export const openSocket = (path: string): WebSocket => new WebSocket(location.origin.replace(/^http/, "ws") + path);
